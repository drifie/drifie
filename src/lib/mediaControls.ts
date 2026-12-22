import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Track } from "./types";
import { LOCK_DISC_EVENT, discArtwork, loadLockDisc } from "./discArtwork";

// Bridge to the system media controls (lock screen, Control Center,
// Dynamic Island, notification, headset buttons).
// - Android: native MediaControls plugin (+ home widget).
// - iOS / web: the W3C Media Session API in WebKit. Without metadata
//   iOS shows the page <title> with a blank cover and +-10s skip
//   buttons; with metadata + previoustrack/nexttrack handlers (and the
//   seek handlers cleared) it shows song, artist, artwork and
//   prev/next like Spotify / Apple Music.
export interface MediaActionEvent {
  action: "play" | "pause" | "toggle" | "next" | "prev" | "seek" | "stop" | "like";
  positionMs?: number;
}

interface MediaControlsNative {
  setNowPlaying(options: {
    title: string;
    artist: string;
    artworkUrl: string;
    durationMs: number;
    positionMs: number;
    playing: boolean;
    trackJson: string;
  }): Promise<void>;
  stop(): Promise<void>;
  consumePending(): Promise<{ trackJson?: string }>;
  addListener(
    eventName: "mediaAction",
    listenerFunc: (event: MediaActionEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "widgetPlay",
    listenerFunc: (event: { trackJson: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const native = registerPlugin<MediaControlsNative>("MediaControls");

function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}


function hasMediaSession(): boolean {
  return typeof navigator !== "undefined" && "mediaSession" in navigator;
}

// Larger artwork for the lock screen. JioSaavn URLs carry a size
// (50x50 / 150x150 / 500x500); YouTube thumbs have a maxres variant.
function hiResArtwork(url: string): string {
  if (!url) return url;
  return url
    .replace(/(\d{2,3})x\1(?=[._-])/, "500x500")
    .replace(/\/(default|mqdefault|hqdefault|sddefault)\.jpg/, "/hqdefault.jpg");
}

let lastWebTrackId: string | null = null;
let lastWebTrack: Track | null = null;

/**
 * Lock screen metadata. Normal square artwork is set at once; with
 * "Lockscreen Disc Artwork" on, the vinyl version is rendered async (cached
 * per song) and swapped in when ready, if the song is still the same.
 */
function setWebMetadata(track: Track): void {
  if (!hasMediaSession()) return;
  const art = hiResArtwork(track.thumbnail || "");
  const meta = (artwork: MediaImage[]) =>
    new MediaMetadata({ title: track.title, artist: track.artist, album: "drifie", artwork });
  try {
    navigator.mediaSession.metadata = meta(
      art
        ? [
            { src: art, sizes: "512x512" },
            { src: track.thumbnail, sizes: "256x256" },
          ]
        : [],
    );
  } catch {
    return;
  }
  if (!loadLockDisc()) return;
  void discArtwork(track, art || track.thumbnail || "").then((disc) => {
    if (!disc || lastWebTrackId !== track.id || !loadLockDisc()) return;
    try {
      navigator.mediaSession.metadata = meta([{ src: disc, sizes: "1024x1024", type: "image/jpeg" }]);
    } catch {
      /* ignore */
    }
  });
}

// Setting toggled in Profile: re-apply to the current song right away.
if (typeof window !== "undefined") {
  window.addEventListener(LOCK_DISC_EVENT, () => {
    if (lastWebTrack && lastWebTrackId === lastWebTrack.id) setWebMetadata(lastWebTrack);
  });
}

function syncWebMediaSession(
  track: Track | null,
  playing: boolean,
  positionMs: number,
  durationMs: number,
): void {
  if (!hasMediaSession()) return;
  const ms = navigator.mediaSession;
  try {
    if (!track) {
      ms.metadata = null;
      ms.playbackState = "none";
      lastWebTrackId = null;
      return;
    }
    if (lastWebTrackId !== track.id || !ms.metadata) {
      lastWebTrackId = track.id;
      lastWebTrack = track;
      setWebMetadata(track);
    }
    ms.playbackState = playing ? "playing" : "paused";
    const dur = durationMs / 1000;
    if (dur > 0 && isFinite(dur) && "setPositionState" in ms) {
      ms.setPositionState({
        duration: dur,
        playbackRate: 1,
        position: Math.min(Math.max(0, positionMs / 1000), dur),
      });
    }
  } catch {
    /* older WebKit: partial support, ignore */
  }
}

export async function syncMediaNowPlaying(
  track: Track | null,
  playing: boolean,
  positionMs: number,
  durationMsOverride?: number,
): Promise<void> {
  if (!isNativeAndroid()) {
    syncWebMediaSession(
      track,
      playing,
      positionMs,
      durationMsOverride && durationMsOverride > 0
        ? durationMsOverride
        : (track?.durationSec || 0) * 1000,
    );
    return;
  }
  try {
    if (!track) {
      await native.stop();
      return;
    }
    await native.setNowPlaying({
      title: track.title,
      artist: track.artist,
      artworkUrl: track.thumbnail || "",
      durationMs:
        durationMsOverride && durationMsOverride > 0
          ? Math.round(durationMsOverride)
          : (track.durationSec || 0) * 1000,
      positionMs: Math.round(positionMs),
      playing,
      trackJson: JSON.stringify(track),
    });
  } catch {
    /* plugin missing (web build) — ignore */
  }
}

function parseTrackJson(json: string | undefined): Track | null {
  if (!json) return null;
  try {
    const t = JSON.parse(json) as Track;
    if (!t || typeof t.title !== "string" || typeof t.id !== "string") return null;
    return t;
  } catch {
    return null;
  }
}

/**
 * Registers the transport + widget listeners once. Returns an
 * unsubscribe function. Also drains any widget tap that cold-started
 * the app before JS was listening.
 */
export function registerMediaHandlers(handlers: {
  onAction: (action: MediaActionEvent["action"], positionMs: number) => void;
  onWidgetTrack: (track: Track) => void;
}): () => void {
  if (!isNativeAndroid()) return registerWebMediaHandlers(handlers.onAction);
  const handles: PluginListenerHandle[] = [];
  let disposed = false;
  void (async () => {
    try {
      handles.push(
        await native.addListener("mediaAction", (e) => {
          handlers.onAction(e.action, e.positionMs ?? 0);
        }),
      );
      handles.push(
        await native.addListener("widgetPlay", (e) => {
          const t = parseTrackJson(e.trackJson);
          if (t) handlers.onWidgetTrack(t);
        }),
      );
      const pending = await native.consumePending().catch(() => null);
      if (!disposed) {
        const t = parseTrackJson(pending?.trackJson);
        if (t) handlers.onWidgetTrack(t);
      }
    } catch {
      /* ignore */
    }
  })();
  return () => {
    disposed = true;
    for (const h of handles) {
      void h.remove().catch(() => {});
    }
  };
}

function registerWebMediaHandlers(
  onAction: (action: MediaActionEvent["action"], positionMs: number) => void,
): () => void {
  if (!hasMediaSession()) return () => {};
  const ms = navigator.mediaSession;
  const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(a, h);
    } catch {
      /* action not supported on this WebKit */
    }
  };
  set("play", () => onAction("play", 0));
  set("pause", () => onAction("pause", 0));
  set("stop", () => onAction("stop", 0));
  set("previoustrack", () => onAction("prev", 0));
  set("nexttrack", () => onAction("next", 0));
  set("seekto", (d) => {
    if (d.seekTime != null) onAction("seek", d.seekTime * 1000);
  });
  // Clearing these is what makes iOS show track skip buttons instead
  // of the +-10s jump buttons.
  set("seekbackward", null);
  set("seekforward", null);
  return () => {
    for (const a of ["play", "pause", "stop", "previoustrack", "nexttrack", "seekto"] as MediaSessionAction[]) {
      set(a, null);
    }
  };
}

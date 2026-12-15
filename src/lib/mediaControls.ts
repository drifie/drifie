import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Track } from "./types";

// Bridge to the native Android media session (lock screen, control
// center, notification, headset buttons) and home widget. On web /
// iOS every call is a no-op — iOS uses the WebKit media session via
// the audio element itself.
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

export async function syncMediaNowPlaying(
  track: Track | null,
  playing: boolean,
  positionMs: number,
  durationMsOverride?: number,
): Promise<void> {
  if (!isNativeAndroid()) return;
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
  if (!isNativeAndroid()) return () => {};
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

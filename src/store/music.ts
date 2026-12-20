import { create } from "zustand";
import { persist } from "zustand/middleware";
import { fetchJson, playableUrl, resolveYoutubeUrl } from "../core/api";
import { offlineSource, loadOfflineRegistry, removeOfflineEntry, saveTrackOffline, clearAllOffline } from "../core/downloads";
import { hashPin, uid } from "../core/storage";
import { applyTheme } from "../core/theme";
import { trackKey } from "../core/track";
import { clamp } from "../core/storage";
import type {
  AppSettings,
  DownloadEntry,
  HistoryEntry,
  RepeatMode,
  SearchTerm,
  ThemeMode,
  Toast,
  Track,
  UserProfile,
} from "../core/types";

export type JamMode = "none" | "host" | "listener";

export interface LikedEntry {
  track: Track;
  at: number;
}

export interface MusicState {
  liked: Record<string, LikedEntry>;
  history: HistoryEntry[];
  searches: SearchTerm[];
  profile: UserProfile;
  settings: AppSettings;
  downloads: DownloadEntry[];
  busyDownloads: Record<string, "working" | "error">;

  queue: Track[];
  queueLabel: string;
  index: number;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  error: string | null;
  shuffle: boolean;
  repeat: RepeatMode;
  playerOpen: boolean;

  jamMode: JamMode;
  jamRoomId: string | null;
  jamHook: (() => void) | null;

  toasts: Toast[];
  locked: boolean;

  toggleLike: (track: Track) => void;
  recordPlay: (track: Track) => void;
  addSearch: (query: string) => void;
  removeSearch: (query: string) => void;
  clearSearches: () => void;
  removeHistory: (id: string) => void;
  clearHistory: () => void;
  updateProfile: (patch: Partial<UserProfile>) => void;
  setTheme: (theme: ThemeMode) => void;
  setTint: (tint: number) => void;
  setPin: (pin: string | null) => Promise<void>;
  lockNow: () => void;
  unlock: (pin: string) => Promise<boolean>;

  hydrateDownloads: () => void;
  downloadTrack: (track: Track) => Promise<void>;
  removeDownload: (id: string) => Promise<void>;
  clearDownloads: () => Promise<void>;

  playTracks: (tracks: Track[], startIndex?: number, opts?: { shuffle?: boolean; label?: string }) => void;
  playTrack: (track: Track) => void;
  addToQueue: (tracks: Track[], silent?: boolean) => void;
  playNextTrack: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  clearUpcoming: () => void;
  jumpTo: (index: number) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (positionMs: number) => void;
  seekLocal: (positionMs: number) => void;
  setShuffle: (value: boolean) => void;
  cycleRepeat: () => void;
  setPlayerOpen: (open: boolean) => void;

  setJamHook: (hook: (() => void) | null) => void;
  loadJamQueue: (
    queue: Track[],
    opts: { playing: boolean; positionMs: number; roomId: string; mode: JamMode; label?: string },
  ) => void;
  syncJam: (playing: boolean, positionMs: number, force?: boolean, toleranceMs?: number) => void;
  clearJam: () => void;

  pushToast: (message: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: string) => void;
}

// ---------------------------------------------------------------------------
// Audio engine (single HTMLAudioElement lives outside React state)
// ---------------------------------------------------------------------------
let audio: HTMLAudioElement | null = null;
let loadToken = 0;
let recordedForToken = -1;
let fallbackTried = false;
let switching = false;
let switchTimer: number | null = null;
let errorStreak = 0;
let pendingSeekMs: number | null = null;
let pendingAutoPlay = false;

function setSwitchFlag(ms = 500): void {
  switching = true;
  if (switchTimer) window.clearTimeout(switchTimer);
  switchTimer = window.setTimeout(() => {
    switching = false;
    switchTimer = null;
  }, ms);
}

function currentTrack(): Track | null {
  const s = useMusicStore.getState();
  return s.queue[s.index] ?? null;
}

function syncPositionState(): void {
  try {
    const ms = (navigator as unknown as { mediaSession?: any }).mediaSession;
    if (!ms) return;
    const s = useMusicStore.getState();
    const dur = s.durationMs / 1000;
    if (!(dur > 0) || !Number.isFinite(dur)) return;
    const pos = clamp(s.positionMs / 1000, 0, dur);
    ms.setPositionState?.({ duration: dur, playbackRate: 1, position: pos });
  } catch {
    /* older WebKit */
  }
}

function syncMediaMetadata(track: Track | null): void {
  try {
    const ms = (navigator as unknown as { mediaSession?: any }).mediaSession;
    if (!ms) return;
    if (!track) {
      ms.metadata = null;
      ms.playbackState = "none";
      return;
    }
    const Ctor = (window as unknown as { MediaMetadata?: any }).MediaMetadata;
    if (Ctor) {
      ms.metadata = new Ctor({
        title: track.title,
        artist: track.artist,
        album: track.album || "drifie",
        artwork: track.thumbnail ? [{ src: track.thumbnail, sizes: "512x512" }] : [],
      });
    }
    ms.playbackState = useMusicStore.getState().isPlaying ? "playing" : "paused";
  } catch {
    /* ignore */
  }
}

function syncPlaybackState(playing: boolean): void {
  try {
    const ms = (navigator as unknown as { mediaSession?: any }).mediaSession;
    if (ms) ms.playbackState = playing ? "playing" : "paused";
  } catch {
    /* ignore */
  }
}

function handleFatalAudioError(message: string): void {
  const st = useMusicStore.getState();
  errorStreak += 1;
  useMusicStore.setState({ isPlaying: false, isBuffering: false, error: message });
  syncPlaybackState(false);
  if (errorStreak <= 2 && st.queue.length > 1 && st.jamMode === "none") {
    window.setTimeout(() => {
      const cur = useMusicStore.getState();
      if (cur.error) cur.nextTrack();
    }, 650);
  } else {
    errorStreak = 0;
    st.pushToast(message, "error");
  }
}

function handleAudioError(): void {
  const track = currentTrack();
  if (!track || !audio || !audio.src) return;
  if (track.source === "youtube" && !fallbackTried) {
    fallbackTried = true;
    const token = loadToken;
    resolveYoutubeUrl(track.id)
      .then((url) => {
        if (!url || token !== loadToken || !audio) {
          handleFatalAudioError("Couldn't play " + track.title);
          return;
        }
        pendingAutoPlay = true;
        switching = true;
        audio.src = url;
        audio.load();
      })
      .catch(() => handleFatalAudioError("Couldn't play " + track.title));
    return;
  }
  handleFatalAudioError("Couldn't play " + track.title);
}

function handleEnded(): void {
  const st = useMusicStore.getState();
  const track = currentTrack();
  if (!track) return;
  if (st.jamMode !== "none") {
    st.jamHook?.();
    return;
  }
  if (st.repeat === "one") {
    replayCurrent();
    return;
  }
  if (st.repeat === "off" && !st.shuffle && st.index >= st.queue.length - 1) {
    useMusicStore.setState({ isPlaying: false, isBuffering: false, positionMs: Math.round(st.durationMs) });
    syncPlaybackState(false);
    return;
  }
  st.nextTrack();
}

function ensureAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (audio) return audio;
  const el = new Audio();
  el.preload = "auto";
  el.addEventListener("loadedmetadata", () => {
    if (audio !== el) return;
    const track = currentTrack();
    const realDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : (track?.durationSec ?? 0) * 1000;
    useMusicStore.setState({ durationMs: realDur });
    if (pendingSeekMs != null) {
      const want = Math.max(0, pendingSeekMs);
      pendingSeekMs = null;
      try {
        el.currentTime = want / 1000;
      } catch {
        /* ignore */
      }
      useMusicStore.setState({ positionMs: Math.round(want) });
      if (pendingAutoPlay) {
        pendingAutoPlay = false;
        el.play().catch((err: { name?: string }) => {
          if (err?.name !== "AbortError") {
            useMusicStore.setState({ isPlaying: false, isBuffering: false });
          }
        });
      }
    }
  });
  el.addEventListener("durationchange", () => {
    if (audio !== el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      useMusicStore.setState({ durationMs: Math.round(el.duration * 1000) });
    }
  });
  el.addEventListener("timeupdate", () => {
    if (audio !== el) return;
    const cur = Math.round(el.currentTime * 1000);
    if (pendingSeekMs == null) useMusicStore.setState({ positionMs: cur });
    syncPositionState();
  });
  el.addEventListener("playing", () => {
    if (audio !== el) return;
    switching = false;
    errorStreak = 0;
    pendingSeekMs = null;
    pendingAutoPlay = false;
    useMusicStore.setState({ isPlaying: true, isBuffering: false, error: null });
    syncPlaybackState(true);
    const st = useMusicStore.getState();
    const track = st.queue[st.index];
    if (track && recordedForToken !== loadToken) {
      recordedForToken = loadToken;
      st.recordPlay(track);
    }
  });
  el.addEventListener("waiting", () => {
    if (audio === el) useMusicStore.setState({ isBuffering: true });
  });
  el.addEventListener("canplay", () => {
    if (audio === el) useMusicStore.setState({ isBuffering: false });
  });
  el.addEventListener("pause", () => {
    if (audio !== el) return;
    if (switching || el.ended) return;
    if (useMusicStore.getState().isPlaying) {
      useMusicStore.setState({ isPlaying: false, isBuffering: false });
      syncPlaybackState(false);
    }
  });
  el.addEventListener("ended", () => {
    if (audio === el) handleEnded();
  });
  el.addEventListener("error", () => {
    if (audio !== el) return;
    handleAudioError();
  });
  audio = el;
  return el;
}

// Loads the current queue entry into the audio element.
function loadCurrent(opts: { play: boolean; startMs?: number }): void {
  const el = ensureAudio();
  const st = useMusicStore.getState();
  const track = st.queue[st.index];
  if (!el) return;
  if (!track) {
    useMusicStore.setState({ isPlaying: false, isBuffering: false });
    return;
  }
  loadToken += 1;
  fallbackTried = false;
  setSwitchFlag();
  const dl = st.downloads.find((d) => d.id === trackKey(track));
  const src = offlineSource(dl) || playableUrl(track);
  if (!src) {
    handleFatalAudioError("Couldn't play " + track.title);
    return;
  }
  pendingAutoPlay = opts.play;
  pendingSeekMs = opts.startMs != null && opts.startMs > 0 ? opts.startMs : null;
  const startPos = pendingSeekMs ?? 0;
  useMusicStore.setState({
    isPlaying: opts.play,
    isBuffering: true,
    error: null,
    positionMs: Math.round(startPos),
    durationMs: (track.durationSec || 0) * 1000,
  });
  try {
    el.pause();
  } catch {
    /* ignore */
  }
  el.src = src;
  el.load();
  if (pendingSeekMs == null) {
    const wantPlay = opts.play;
    if (wantPlay) {
      el.play().catch((err: { name?: string }) => {
        if (err?.name === "AbortError") return;
        // Autoplay blocked or unsupported source.
        if (useMusicStore.getState().queue[useMusicStore.getState().index]?.id === track.id) {
          useMusicStore.setState({ isPlaying: false, isBuffering: false });
          syncPlaybackState(false);
        }
      });
    }
  }
  syncMediaMetadata(track);
}

function replayCurrent(): void {
  const el = ensureAudio();
  if (!el || !currentTrack()) return;
  try {
    el.currentTime = 0;
  } catch {
    /* ignore */
  }
  useMusicStore.setState({ isPlaying: true, positionMs: 0, error: null });
  el.play().catch(() => {});
  syncPlaybackState(true);
}

function shuffled(list: Track[], firstIndex = 0): Track[] {
  const first = list[firstIndex];
  const rest = list.filter((_, i) => i !== firstIndex);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first ? [first, ...rest] : rest;
}

function cleanupQueueAfterRemoval(queue: Track[], index: number, removed: number): { queue: Track[]; index: number } {
  const next = queue.slice();
  next.splice(removed, 1);
  let nextIndex = index;
  if (removed < index) nextIndex = index - 1;
  if (removed === index) nextIndex = Math.min(index, next.length - 1);
  return { queue: next, index: Math.max(0, nextIndex) };
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
const DEFAULT_PROFILE: UserProfile = { name: "Listener", avatar: "🎧" };
const DEFAULT_SETTINGS: AppSettings = { tint: 0, theme: "system", lockHash: null };

export const useMusicStore = create<MusicState>()(
  persist(
    (set, get) => ({
      liked: {},
      history: [],
      searches: [],
      profile: DEFAULT_PROFILE,
      settings: DEFAULT_SETTINGS,
      downloads: [],
      busyDownloads: {},

      queue: [],
      queueLabel: "",
      index: 0,
      isPlaying: false,
      isBuffering: false,
      positionMs: 0,
      durationMs: 0,
      error: null,
      shuffle: false,
      repeat: "off",
      playerOpen: false,

      jamMode: "none",
      jamRoomId: null,
      jamHook: null,

      toasts: [],
      locked: false,

      // ------------------------------ library ------------------------------
      toggleLike: (track) => {
        const key = trackKey(track);
        const liked = { ...get().liked };
        if (liked[key]) {
          delete liked[key];
          set({ liked });
          get().pushToast("Removed from Liked Songs", "info");
        } else {
          liked[key] = { track, at: Date.now() };
          set({ liked });
          get().pushToast("Added to Liked Songs", "success");
        }
      },

      recordPlay: (track) => {
        const key = trackKey(track);
        const prev = get().history;
        const existing = prev.find((h) => trackKey(h.track) === key);
        const entry: HistoryEntry = {
          track,
          plays: (existing?.plays ?? 0) + 1,
          lastAt: Date.now(),
        };
        const history = [entry, ...prev.filter((h) => trackKey(h.track) !== key)].slice(0, 80);
        set({ history });
      },

      addSearch: (query) => {
        const q = query.trim();
        if (!q) return;
        const prev = get().searches;
        const existing = prev.find((s) => s.query.toLowerCase() === q.toLowerCase());
        const entry: SearchTerm = {
          query: existing?.query ?? q,
          count: (existing?.count ?? 0) + 1,
          lastAt: Date.now(),
        };
        const searches = [entry, ...prev.filter((s) => s.query.toLowerCase() !== q.toLowerCase())].slice(0, 12);
        set({ searches });
      },

      removeSearch: (query) => {
        set({ searches: get().searches.filter((s) => s.query !== query) });
      },

      clearSearches: () => set({ searches: [] }),

      removeHistory: (id) => {
        set({ history: get().history.filter((h) => h.track.id !== id) });
      },

      clearHistory: () => {
        set({ history: [] });
        get().pushToast("Listening history cleared", "info");
      },

      updateProfile: (patch) => {
        const profile = { ...get().profile, ...patch };
        set({ profile });
      },

      setTheme: (theme) => {
        applyTheme(theme);
        set({ settings: { ...get().settings, theme } });
      },

      setTint: (tint) => {
        set({ settings: { ...get().settings, tint: clamp(tint, 0, 3) } });
      },

      setPin: async (pin) => {
        if (!pin) {
          set({ settings: { ...get().settings, lockHash: null }, locked: false });
          get().pushToast("App lock removed", "info");
          return;
        }
        const hash = await hashPin(pin);
        set({ settings: { ...get().settings, lockHash: hash } });
        get().pushToast("App lock enabled", "success");
      },

      lockNow: () => {
        if (get().settings.lockHash) set({ locked: true });
      },

      unlock: async (pin) => {
        const hash = get().settings.lockHash;
        if (!hash) {
          set({ locked: false });
          return true;
        }
        const input = await hashPin(pin);
        if (input === hash) {
          set({ locked: false });
          return true;
        }
        return false;
      },

      // ----------------------------- downloads -----------------------------
      hydrateDownloads: () => {
        const entries = loadOfflineRegistry();
        const merged = entries.slice();
        // keep in-memory web entries that are not in the registry
        for (const d of get().downloads) {
          if (!d.uri && d.objectUrl && !merged.some((m) => m.id === d.id)) merged.push(d);
        }
        set({ downloads: merged });
      },

      downloadTrack: async (track) => {
        const key = trackKey(track);
        if (get().downloads.some((d) => d.id === key) || get().busyDownloads[key] === "working") {
          get().pushToast("Already saved offline", "info");
          return;
        }
        set({ busyDownloads: { ...get().busyDownloads, [key]: "working" } });
        try {
          const url = playableUrl(track);
          if (!url) throw new Error("No downloadable source");
          const entry = await saveTrackOffline(track, url);
          set((s) => {
            const busy = { ...s.busyDownloads };
            delete busy[key];
            return {
              downloads: [entry, ...s.downloads.filter((d) => d.id !== key)],
              busyDownloads: busy,
            };
          });
          get().pushToast("Saved for offline listening", "success");
        } catch {
          set((s) => ({ busyDownloads: { ...s.busyDownloads, [key]: "error" } }));
          get().pushToast("Couldn't download this track", "error");
        }
      },

      removeDownload: async (id) => {
        const entry = get().downloads.find((d) => d.id === id);
        if (!entry) return;
        await removeOfflineEntry(entry).catch(() => {});
        set({ downloads: get().downloads.filter((d) => d.id !== id) });
        get().pushToast("Removed download", "info");
      },

      clearDownloads: async () => {
        const list = get().downloads;
        await clearAllOffline(list);
        set({ downloads: [] });
        get().pushToast("Downloads cleared", "info");
      },

      // ------------------------------ player -------------------------------
      playTracks: (rawTracks, startIndex = 0, opts = {}) => {
        const st = get();
        const tracks = rawTracks.filter((t) => t && t.id);
        if (!tracks.length) return;
        const start = clamp(startIndex, 0, tracks.length - 1);
        const queue = opts.shuffle ? shuffled(tracks, start) : tracks.slice();
        set({
          queue,
          index: 0,
          queueLabel: opts.label ?? "",
          shuffle: opts.shuffle ? true : st.shuffle,
        });
        loadCurrent({ play: true });
        if (opts.shuffle) get().pushToast("Shuffle play", "info");
      },

      playTrack: (track) => {
        get().playTracks([track], 0);
      },

      addToQueue: (tracks, silent = false) => {
        const st = get();
        const list = tracks.filter((t) => t && t.id);
        if (!list.length) return;
        if (!st.queue.length) {
          get().playTracks(list, 0, { label: st.queueLabel });
          return;
        }
        const queue = [...st.queue, ...list].slice(0, 400);
        set({ queue });
        if (!silent) {
          get().pushToast(list.length > 1 ? "Added " + list.length + " tracks to queue" : "Added to queue", "success");
        }
      },

      playNextTrack: (track) => {
        const st = get();
        if (!st.queue.length) {
          get().playTracks([track], 0);
          return;
        }
        const queue = st.queue.slice();
        queue.splice(st.index + 1, 0, track);
        set({ queue });
        get().pushToast("Playing next", "success");
      },

      removeFromQueue: (index) => {
        const st = get();
        if (index < 0 || index >= st.queue.length) return;
        const wasCurrent = index === st.index;
        const res = cleanupQueueAfterRemoval(st.queue, st.index, index);
        if (!res.queue.length) {
          if (audio) {
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
          }
          set({ queue: [], index: 0, isPlaying: false, isBuffering: false, positionMs: 0, durationMs: 0, error: null });
          syncPlaybackState(false);
          return;
        }
        if (wasCurrent) {
          set({ queue: res.queue, index: res.index });
          loadCurrent({ play: st.isPlaying });
        } else {
          set({ queue: res.queue, index: res.index });
        }
      },

      moveQueueItem: (from, to) => {
        const st = get();
        if (from < 0 || from >= st.queue.length || to < 0 || to >= st.queue.length || from === to) return;
        const queue = st.queue.slice();
        const [item] = queue.splice(from, 1);
        queue.splice(to, 0, item);
        let index = st.index;
        if (from === st.index) index = to;
        else if (from < st.index && to >= st.index) index -= 1;
        else if (from > st.index && to <= st.index) index += 1;
        set({ queue, index });
      },

      clearUpcoming: () => {
        const st = get();
        if (!st.queue.length) return;
        set({ queue: [st.queue[st.index]], index: 0 });
        get().pushToast("Queue cleared", "info");
      },

      jumpTo: (index) => {
        const st = get();
        if (index < 0 || index >= st.queue.length || index === st.index) return;
        set({ index });
        loadCurrent({ play: true });
      },

      togglePlay: () => {
        const st = get();
        if (st.jamMode === "listener") return;
        const el = ensureAudio();
        if (!el) return;
        if (!st.queue.length) return;
        if (el.paused) {
          if (!el.src) {
            loadCurrent({ play: true });
            return;
          }
          set({ isPlaying: true, error: null });
          el.play().catch(() => {
            set({ isPlaying: false });
          });
        } else {
          el.pause();
          set({ isPlaying: false });
        }
      },

      nextTrack: () => {
        const st = get();
        if (st.jamMode !== "none" && st.jamMode !== "host") return;
        const len = st.queue.length;
        if (!len) return;
        let nextIdx: number;
        if (st.shuffle && len > 1) {
          nextIdx = Math.floor(Math.random() * (len - 1));
          if (nextIdx >= st.index) nextIdx += 1;
        } else {
          nextIdx = st.index + 1;
        }
        if (nextIdx >= len) {
          if (st.repeat !== "off" || !st.isPlaying) nextIdx = 0;
          else {
            // manual next at the end wraps around for continuous listening
            nextIdx = 0;
          }
        }
        set({ index: nextIdx });
        loadCurrent({ play: true });
      },

      prevTrack: () => {
        const st = get();
        if (st.jamMode !== "none" && st.jamMode !== "host") return;
        if (st.positionMs > 3000) {
          get().seekTo(0);
          return;
        }
        const idx = st.index > 0 ? st.index - 1 : st.queue.length - 1;
        if (idx === st.index) {
          get().seekTo(0);
          return;
        }
        set({ index: idx });
        loadCurrent({ play: true });
      },

      seekTo: (positionMs) => {
        const st = get();
        if (st.jamMode === "listener") return;
        const el = ensureAudio();
        const max = st.durationMs > 0 ? st.durationMs : Infinity;
        const want = clamp(positionMs, 0, max);
        if (!el) return;
        if (el.readyState >= 1) {
          try {
            el.currentTime = want / 1000;
          } catch {
            /* ignore */
          }
        } else {
          pendingSeekMs = want;
        }
        set({ positionMs: Math.round(want) });
        syncPositionState();
      },

      seekLocal: (positionMs) => {
        get().seekTo(positionMs);
      },

      setShuffle: (value) => {
        set({ shuffle: value });
        get().pushToast(value ? "Shuffle on" : "Shuffle off", "info");
      },

      cycleRepeat: () => {
        const next: RepeatMode = get().repeat === "off" ? "all" : get().repeat === "all" ? "one" : "off";
        set({ repeat: next });
        get().pushToast(next === "off" ? "Repeat off" : next === "all" ? "Repeat all" : "Repeat one", "info");
      },

      setPlayerOpen: (open) => set({ playerOpen: open }),

      // ------------------------------- jam ---------------------------------
      setJamHook: (hook) => set({ jamHook: hook }),

      loadJamQueue: (queue, opts) => {
        if (!queue.length) return;
        set({
          queue: queue.slice(),
          index: 0,
          queueLabel: opts.label ?? "Jam room",
          jamMode: opts.mode,
          jamRoomId: opts.roomId,
        });
        loadCurrent({ play: opts.playing, startMs: Math.max(0, opts.positionMs) });
      },

      syncJam: (playing, positionMs, force = false, toleranceMs = 900) => {
        const el = ensureAudio();
        const st = get();
        const track = st.queue[st.index];
        if (!el || !track) return;
        const wantPos = Math.max(0, positionMs);
        if (el.readyState < 1 || !el.src) {
          pendingSeekMs = wantPos;
          pendingAutoPlay = playing;
          if (playing !== st.isPlaying) set({ isPlaying: playing });
          return;
        }
        const targetSec = wantPos / 1000;
        const driftMs = Math.abs(el.currentTime - targetSec) * 1000;
        const tol = playing ? toleranceMs : Math.min(toleranceMs, 350);
        if (force || driftMs > tol) {
          try {
            el.currentTime = targetSec;
          } catch {
            /* ignore */
          }
          set({ positionMs: Math.round(wantPos) });
        }
        if (playing) {
          if (el.paused) {
            set({ isPlaying: true });
            el.play().catch(() => {});
          } else if (!st.isPlaying) {
            set({ isPlaying: true });
          }
        } else {
          if (!el.paused) el.pause();
          if (st.isPlaying) set({ isPlaying: false, isBuffering: false });
        }
      },

      clearJam: () => set({ jamMode: "none", jamRoomId: null }),

      // ------------------------------ toasts -------------------------------
      pushToast: (message, kind = "info") => {
        const id = uid();
        set({ toasts: [...get().toasts.slice(-2), { id, message, kind }] });
        window.setTimeout(() => get().dismissToast(id), 3200);
      },

      dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
    }),
    {
      name: "drifie.v3.music",
      version: 1,
      partialize: (s) => ({
        liked: s.liked,
        history: s.history,
        searches: s.searches,
        profile: s.profile,
        settings: s.settings,
        downloads: s.downloads.filter((d) => !!d.uri),
        queue: s.queue.slice(0, 150),
        queueLabel: s.queueLabel,
        index: Math.min(s.index, Math.max(0, Math.min(s.queue.length, 150) - 1)),
        shuffle: s.shuffle,
        repeat: s.repeat,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<MusicState>;
        const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) };
        const queue = Array.isArray(p.queue) ? p.queue : [];
        const index = clamp(Number(p.index ?? 0), 0, Math.max(0, queue.length - 1));
        return {
          ...current,
          ...p,
          settings,
          profile: { ...DEFAULT_PROFILE, ...(p.profile ?? {}) },
          liked: p.liked ?? {},
          history: Array.isArray(p.history) ? p.history : [],
          searches: Array.isArray(p.searches) ? p.searches : [],
          downloads: Array.isArray(p.downloads) ? p.downloads : [],
          queue,
          index,
          queueLabel: p.queueLabel ?? "",
          isPlaying: false,
          isBuffering: false,
          positionMs: 0,
          durationMs: (queue[index]?.durationSec ?? 0) * 1000,
          error: null,
          playerOpen: false,
          jamMode: "none" as JamMode,
          jamRoomId: null,
          jamHook: null,
          toasts: [],
          locked: !!settings.lockHash,
        };
      },
    },
  ),
);

// ---------------------------------------------------------------------------
// System integration (Media Session)
// ---------------------------------------------------------------------------
export function initMediaControls(): void {
  ensureAudio();
  if (typeof navigator === "undefined") return;
  const ms = (navigator as unknown as { mediaSession?: any }).mediaSession;
  if (!ms) return;
  const handlers: Array<[string, (details?: any) => void]> = [
    ["play", () => { if (!useMusicStore.getState().isPlaying) useMusicStore.getState().togglePlay(); }],
    ["pause", () => { if (useMusicStore.getState().isPlaying) useMusicStore.getState().togglePlay(); }],
    ["previoustrack", () => useMusicStore.getState().prevTrack()],
    ["nexttrack", () => useMusicStore.getState().nextTrack()],
    ["stop", () => { if (useMusicStore.getState().isPlaying) useMusicStore.getState().togglePlay(); }],
    ["seekto", (d) => { if (typeof d?.seekTime === "number") useMusicStore.getState().seekTo(d.seekTime * 1000); }],
    ["seekbackward", (d) => useMusicStore.getState().seekTo(useMusicStore.getState().positionMs - (d?.seekOffset ?? 10) * 1000)],
    ["seekforward", (d) => useMusicStore.getState().seekTo(useMusicStore.getState().positionMs + (d?.seekOffset ?? 10) * 1000)],
  ];
  for (const [action, handler] of handlers) {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      /* action unsupported */
    }
  }
}

export function bootMusicStore(): void {
  const st = useMusicStore.getState();
  applyTheme(st.settings.theme);
  st.hydrateDownloads();
  initMediaControls();
}

// Selectors / helpers
export function likedList(liked: Record<string, LikedEntry>): LikedEntry[] {
  return Object.values(liked).sort((a, b) => b.at - a.at);
}

export function historyTracks(history: HistoryEntry[]): Track[] {
  return history.map((h) => h.track);
}

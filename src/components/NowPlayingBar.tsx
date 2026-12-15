import React from "react";
import { createPortal } from "react-dom";
import { useJamStore } from "../lib/store";
import { apiOrigin } from "../lib/config";
import {
  PlayIcon,
  PauseIcon,
  SkipPrevIcon,
  SkipNextIcon,
  ShuffleIcon,
  RepeatIcon,
  HeartIcon,
  VolumeIcon,
  MuteIcon,
  QueueIcon,
} from "./icons";

function fmt(ms: number) {
  if (!ms || !isFinite(ms)) return "0:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function NowPlayingBar() {
  // ---- Personal state (used when not in a room) ---------------------------
  const personalQueue = useJamStore((s) => s.personalQueue);
  const personalIdx = useJamStore((s) => s.personalIdx);
  const personalPlaying = useJamStore((s) => s.personalPlaying);
  const personalPositionMs = useJamStore((s) => s.personalPositionMs);
  const shuffle = useJamStore((s) => s.shuffle);
  const repeatMode = useJamStore((s) => s.repeatMode);
  const toggleShuffle = useJamStore((s) => s.toggleShuffle);
  const cycleRepeat = useJamStore((s) => s.cycleRepeat);
  const liked = useJamStore((s) => s.liked);
  const toggleLike = useJamStore((s) => s.toggleLike);
  const personalPlay = useJamStore((s) => s.personalPlay);
  const personalPause = useJamStore((s) => s.personalPause);
  const personalNext = useJamStore((s) => s.personalNext);
  const personalPrev = useJamStore((s) => s.personalPrev);
  const personalSeek = useJamStore((s) => s.personalSeek);
  const personalRemove = useJamStore((s) => s.personalRemove);
  const personalClear = useJamStore((s) => s.personalClear);

  // ---- Jam / room state -----------------------------------------------
  const room = useJamStore((s) => s.room);
  const myRole = useJamStore((s) => s.myRole);
  const play = useJamStore((s) => s.play);
  const pause = useJamStore((s) => s.pause);
  const next = useJamStore((s) => s.next);
  const seek = useJamStore((s) => s.seek);
  const recordPlay = useJamStore((s) => s.recordPlay);
  const removeFromQueue = useJamStore((s) => s.removeFromQueue);

  const audioRef = useJamStore((s) => s.audioRef);
  const playIntent = useJamStore((s) => s.playIntent);
  const acknowledge = useJamStore((s) => s.acknowledgePlayIntent);

  // ---- UI feedback state (always declared for stable hook order) -------
  const [liveMs, setLiveMs] = React.useState(0);
  const [liveDur, setLiveDur] = React.useState(0);
  const [audioError, setAudioError] = React.useState<string | null>(null);
  const [readyState, setReadyState] = React.useState<number>(0);
  const [actuallyPlaying, setActuallyPlaying] = React.useState(false);
  const [muted, setMuted] = React.useState(false);
  const [vol, setVol] = React.useState(0.7);
  const [seeking, setSeeking] = React.useState(false);
  const [seekPreview, setSeekPreview] = React.useState<number | null>(null);
  const lastServerTsRef = React.useRef<number>(Date.now());
  const [queueOpen, setQueueOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [sheetClosing, setSheetClosing] = React.useState(false);
  const [artView, setArtView] = React.useState(0);
  const artStartRef = React.useRef<{
    x: number;
    y: number;
    disabled: boolean;
    maxDx: number;
    minDx: number;
  } | null>(null);
  const artSwipedRef = React.useRef(false);
  const artDown = (e: React.PointerEvent) => {
    artStartRef.current = { x: e.clientX, y: e.clientY, disabled: false, maxDx: 0, minDx: 0 };
    artSwipedRef.current = false;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const artMove = (e: React.PointerEvent) => {
    const s = artStartRef.current;
    if (!s || s.disabled) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dy) > 64 && Math.abs(dy) > Math.abs(dx) * 1.6) {
      s.disabled = true;
      return;
    }
    s.maxDx = Math.max(s.maxDx, dx);
    s.minDx = Math.min(s.minDx, dx);
  };
  const artEnd = (e: React.PointerEvent) => {
    const s = artStartRef.current;
    artStartRef.current = null;
    if (!s || s.disabled) return;
    const dx = e.clientX - s.x;
    if (Math.min(s.minDx, dx) < -48) {
      artSwipedRef.current = true;
      setArtView((v) => Math.min(2, v + 1));
    } else if (Math.max(s.maxDx, dx) > 48) {
      artSwipedRef.current = true;
      setArtView((v) => Math.max(0, v - 1));
    }
  };
  const [lyricsData, setLyricsData] = React.useState<{
    synced: boolean;
    lines: { timeMs: number | null; text: string }[];
  } | null>(null);
  const [lyricsLoading, setLyricsLoading] = React.useState(false);
  const lyricsCacheRef = React.useRef(
    new Map<string, { synced: boolean; lines: { timeMs: number | null; text: string }[] }>(),
  );
  const sheetClosingRef = React.useRef(false);
  const openSheet = () => {
    sheetClosingRef.current = false;
    setSheetClosing(false);
    setSheetOpen(true);
    try {
      // A history entry so the system/browser back button lands here
      // first (close the sheet) instead of leaving the page/app.
      window.history.pushState({ drifieSheet: true }, "");
    } catch {
      /* ignore */
    }
  };
  const closeSheet = (popHistory = true) => {
    if (!sheetOpen || sheetClosingRef.current) return;
    sheetClosingRef.current = true;
    setSheetClosing(true);
    window.setTimeout(() => {
      setSheetOpen(false);
      setSheetClosing(false);
      sheetClosingRef.current = false;
      if (popHistory) {
        try {
          window.history.back();
        } catch {
          /* ignore */
        }
      }
    }, 220);
  };
  const queueWrapRef = React.useRef<HTMLDivElement | null>(null);
  // The browser can fire the HTMLAudioElement `ended` event more than once
  // around the moment a new src is loaded. Track the last track we
  // advanced off of so a duplicate event doesn't re-advance the queue
  // (which would cause the next track to be skipped past).
  const lastEndedTrackIdRef = React.useRef<string | null>(null);

  // ---- What we're showing -----------------------------------------------
  const personalTrack = personalIdx >= 0 ? personalQueue[personalIdx] : null;
  const jamTrack = room ? room.queue.find((t) => t.id === room.currentTrackId) ?? null : null;
  // Show/control the jam track only while the room actually has one.
  // An idle jam room must not hide personal playback (audibly playing
  // while the bar wrongly said "Pick a song to start playing").
  const inJam = !!room && !!jamTrack;
  const track = jamTrack ?? personalTrack;
  const isHost = myRole === "host";

  // Extrapolated position between server snapshots (room mode) — copy of
  // JamRoom's smoother.
  // Smooth animation loop: derive liveMs from the right source and write
  // it directly to the seek slider DOM at refresh-rate (60fps) to avoid
  // the perceptible lag of a 250ms setInterval poll. The formatted time
  // label still re-renders via React state at a coarser cadence.
  const desktopSeekRef = React.useRef<HTMLInputElement | null>(null);
  const mobileSeekRef = React.useRef<HTMLInputElement | null>(null);
  const desktopTimeRef = React.useRef<HTMLSpanElement | null>(null);
  const mobileTimeRef = React.useRef<HTMLDivElement | null>(null);
  const desktopDurRef = React.useRef<HTMLSpanElement | null>(null);
  const mobileDurRef = React.useRef<HTMLSpanElement | null>(null);
  const sheetSeekRef = React.useRef<HTMLInputElement | null>(null);
  const sheetTimeRef = React.useRef<HTMLSpanElement | null>(null);
  const sheetDurRef = React.useRef<HTMLSpanElement | null>(null);
  // dur lives in a ref so the rAF loop can read the latest value
  // without re-subscribing on every render.
  const durRef = React.useRef(0);

  React.useEffect(() => {
    if (!room) return;
    lastServerTsRef.current = Date.now();
    setLiveMs(room.positionMs);
  }, [room?.positionMs, room?.isPlaying]);

  // When the active track changes, clear the ended-guard so the new
  // track's natural end can fire host_next.
  React.useEffect(() => {
    if (room?.currentTrackId) lastEndedTrackIdRef.current = null;
  }, [room?.currentTrackId]);

  React.useEffect(() => {
    if (!room) return;
    let rafId = 0;
    let lastLabelMs = 0;
    const tick = () => {
      const elapsed = room.isPlaying ? Date.now() - lastServerTsRef.current : 0;
      const ms = room.positionMs + elapsed;
      const curDur = durRef.current;
      const pct = curDur > 0 ? Math.min(100, (ms / curDur) * 100) : 0;
      const labelMs = Math.min(ms, curDur || 0);
      const apply = (slider: HTMLInputElement | null, durEl: HTMLSpanElement | null, timeEl: HTMLSpanElement | null) => {
        if (slider && document.activeElement !== slider) slider.value = String(labelMs);
        if (durEl) durEl.textContent = fmt(curDur);
        if (timeEl) timeEl.textContent = fmt(labelMs);
      };
      const trackStyle = (slider: HTMLInputElement | null) => {
        if (!slider) return;
        if (seeking) return; // user is dragging — they're driving the visual
        slider.style.setProperty(
          "--track",
          `linear-gradient(to right, #fa2d48 ${pct}%, #dcdce3 ${pct}%)`,
        );
      };
      trackStyle(desktopSeekRef.current);
      trackStyle(mobileSeekRef.current);
      trackStyle(sheetSeekRef.current);
      apply(desktopSeekRef.current, desktopDurRef.current, desktopTimeRef.current);
      apply(mobileSeekRef.current, mobileDurRef.current, mobileTimeRef.current);
      apply(sheetSeekRef.current, sheetDurRef.current, sheetTimeRef.current);
      // Keep React state fresh for any labels/derivations not yet in refs,
      // but only refresh every ~120 ms to avoid render churn.
      if (labelMs - lastLabelMs > 120 || lastLabelMs - labelMs > 120) {
        lastLabelMs = labelMs;
        setLiveMs(labelMs);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [room, seeking]);

  // Personal-mode animation loop (mirrors the room-mode loop above).
  React.useEffect(() => {
    if (room?.currentTrackId) return; // only when no jam track is driving
    let rafId = 0;
    let lastLabelMs = 0;
    const tick = () => {
      const a = audioRef;
      const curDur = durRef.current;
      const ms = a ? a.currentTime * 1000 : 0;
      const pct = curDur > 0 ? Math.min(100, (ms / curDur) * 100) : 0;
      const labelMs = Math.min(ms, curDur || 0);
      const apply = (slider: HTMLInputElement | null, durEl: HTMLSpanElement | null, timeEl: HTMLSpanElement | null) => {
        if (slider && document.activeElement !== slider) slider.value = String(labelMs);
        if (durEl) durEl.textContent = fmt(curDur);
        if (timeEl) timeEl.textContent = fmt(labelMs);
      };
      const trackStyle = (slider: HTMLInputElement | null) => {
        if (!slider || seeking) return;
        slider.style.setProperty(
          "--track",
          `linear-gradient(to right, #fa2d48 ${pct}%, #dcdce3 ${pct}%)`,
        );
      };
      trackStyle(desktopSeekRef.current);
      trackStyle(mobileSeekRef.current);
      trackStyle(sheetSeekRef.current);
      apply(desktopSeekRef.current, desktopDurRef.current, desktopTimeRef.current);
      apply(mobileSeekRef.current, mobileDurRef.current, mobileTimeRef.current);
      apply(sheetSeekRef.current, sheetDurRef.current, sheetTimeRef.current);
      if (labelMs - lastLabelMs > 120 || lastLabelMs - labelMs > 120) {
        lastLabelMs = labelMs;
        setLiveMs(labelMs);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [room, audioRef, seeking]);

  // Local audio clock + event listeners (personal mode). In jam mode
  // we still subscribe to readyState/errors so the bottom bar can
  // surface problems with the host's stream.
  React.useEffect(() => {
    const a = audioRef;
    if (!a) return;
    const onTime = () => {
      // In personal mode the audio element IS the source of truth;
      // in jam mode the room snapshot drives the position. We mirror
      // personal-mode playback only when no room is active.
      if (!room) setLiveMs(a.currentTime * 1000);
      setLiveDur((isFinite(a.duration) ? a.duration : 0) * 1000);
      setReadyState(a.readyState);
    };
    const onErr = () => {
      const code = a.error?.code;
      const msgs: Record<number, string> = {
        1: "Aborted", 2: "Network", 3: "Decode", 4: "Not supported",
      };
      setAudioError(msgs[code ?? -1] ?? `Audio ${code}`);
    };
    const onCanPlay = () => {
      setReadyState(a.readyState);
      setAudioError(null);
      const s = useJamStore.getState();
      // Resume personal playback once enough data is buffered.
      if (!s.room && s.personalPlaying && a.paused) a.play().catch(() => {});
    };
    const onLoadedData = () => {
      setAudioError(null);
      setReadyState(a.readyState);
      const s = useJamStore.getState();
      if (!s.room && s.personalPlaying && a.paused) a.play().catch(() => {});
    };
    const onPlay = () => {
      setActuallyPlaying(true);
      acknowledge();
    };
    const onPause = () => setActuallyPlaying(false);
    const onEnded = () => {
      const state = useJamStore.getState();
      const trackId = state.room?.currentTrackId
        ?? state.personalQueue[state.personalIdx]?.id
        ?? null;
      if (!trackId) return;
      if (lastEndedTrackIdRef.current === trackId) return; // duplicate event
      lastEndedTrackIdRef.current = trackId;
      if (state.room) {
        // Only the host advances the shared jam queue. Participants'
        // audio elements also fire `ended` (since everyone plays the
        // same stream) but they shouldn't drive the queue.
        if (state.myRole === "host") state.next();
      } else {
        state.personalNext(true);
      }
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("error", onErr);
    a.addEventListener("canplay", onCanPlay);
    a.addEventListener("loadeddata", onLoadedData);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnded);
    const id = setInterval(onTime, 250);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("error", onErr);
      a.removeEventListener("canplay", onCanPlay);
      a.removeEventListener("loadeddata", onLoadedData);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnded);
      clearInterval(id);
    };
  }, [room, audioRef, acknowledge]);

  React.useEffect(() => {
    if (audioRef) audioRef.volume = muted ? 0 : vol;
  }, [vol, muted, audioRef]);

  // Close the expanded player sheet on Escape.
  React.useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  // Browser/Android back while the sheet is open: the pushed history
  // entry already popped, so close without popping again.
  React.useEffect(() => {
    if (!sheetOpen) return;
    const onPop = () => closeSheet(false);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [sheetOpen]);

  // Native back button routed from AppShell via a cancelable event.
  React.useEffect(() => {
    const onNative = (e: Event) => {
      if (sheetOpen) {
        e.preventDefault();
        closeSheet();
      } else if (queueOpen) {
        e.preventDefault();
        setQueueOpen(false);
      }
    };
    window.addEventListener("drifie:native-back", onNative);
    return () => window.removeEventListener("drifie:native-back", onNative);
  }, [sheetOpen, queueOpen]);

  // Clear any stale playback error when the track changes.
  const countedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    setAudioError(null);
    countedRef.current = null;
  }, [track?.id]);

  // Count a listen only once it has actually played for a while
  // (30s, or half the track if shorter) — queue adds and quick
  // taps/restarts must not inflate Most Listened / Recently Played.
  React.useEffect(() => {
    if (!track || !actuallyPlaying) return;
    const half = (track.durationSec || 0) * 500;
    const needed = half > 0 ? Math.min(30000, half) : 30000;
    if (liveMs >= needed && countedRef.current !== track.id) {
      countedRef.current = track.id;
      recordPlay(track);
    }
  }, [liveMs, actuallyPlaying, track, recordPlay]);

  // Synced lyrics for the expanded player (LRCLIB via our backend).
  React.useEffect(() => {
    if (!sheetOpen || !track) return;
    const key = track.id;
    const cached = lyricsCacheRef.current.get(key);
    if (cached) {
      setLyricsData(cached);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    setLyricsData(null);
    void (async () => {
      try {
        const params = new URLSearchParams({ artist: track.artist, title: track.title });
        if (track.durationSec) params.set("duration", String(track.durationSec));
        const res = await fetch(`${apiOrigin()}/api/lyrics?${params.toString()}`);
        const data = res.ok ? await res.json() : { synced: false, lines: [] };
        const normalized = {
          synced: !!data?.synced,
          lines: Array.isArray(data?.lines) ? data.lines : [],
        };
        lyricsCacheRef.current.set(key, normalized);
        if (!cancelled) setLyricsData(normalized);
      } catch {
        if (!cancelled) setLyricsData({ synced: false, lines: [] });
      } finally {
        if (!cancelled) setLyricsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sheetOpen, track?.id]);

  const activeLyricIdx = lyricsData?.synced
    ? lyricsData.lines.reduce(
        (acc, l, i) => (l.timeMs != null && liveMs >= l.timeMs ? i : acc),
        -1,
      )
    : -1;

  // Close the queue popover on Escape or click-outside.
  React.useEffect(() => {
    if (!queueOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQueueOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      const wrap = queueWrapRef.current;
      if (wrap && !wrap.contains(e.target as Node)) setQueueOpen(false);
    };
    window.addEventListener("keydown", onKey);
    // Use mousedown so we close before any click action in the popover
    // would fire; popover-internal clicks still work because the wrap
    // contains the popover via `relative` positioning.
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [queueOpen]);

  // ---- Unified play/pause/seek handlers ---------------------------------
  // Use the *actual* audio element state, not the room snapshot, so
  // that clicking "Pause" on a track that's supposed to be playing but
  // isn't (e.g., right after a host reload where the autoplay was
  // blocked) does the right thing: starts playback instead of being
  // a no-op pause on already-paused audio.
  const actuallyPaused = audioRef ? audioRef.paused : true;
  const doPlay = () => {
    const a = audioRef;
    const atEnd =
      !!a && a.duration > 0 && (a.ended || a.currentTime >= a.duration - 0.25);
    if (atEnd) {
      try {
        a!.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
    if (inJam) {
      if (atEnd) seek(0);
      if (audioRef) audioRef.play().catch(() => {});
      play();
    } else {
      personalPlay();
    }
  };
  const doPause = () => {
    if (inJam) {
      pause();
      if (audioRef) audioRef.pause();
    } else {
      personalPause();
    }
  };
  const doNext = () => {
    if (inJam) {
      next();
    } else {
      personalNext();
    }
  };
  const doPrev = () => {
    if (inJam) {
      // No remote prev yet; play() at the host is the only operator.
      return;
    } else {
      personalPrev();
    }
  };
  const commitSeek = (ms: number) => {
    const a = audioRef;
    if (a) a.currentTime = ms / 1000;
    if (inJam) seek(ms);
    else personalSeek(ms);
  };
  const isPlaying = inJam ? !!room?.isPlaying : personalPlaying;
  const dur = liveDur || (track?.durationSec ?? 0) * 1000 || 0;
  const progress = dur > 0 ? Math.min(100, (liveMs / dur) * 100) : 0;
  const hostCanControl = inJam ? isHost : true;

  // Keep the rAF-read ref in sync with the derived duration.
  React.useEffect(() => {
    durRef.current = dur;
  }, [dur]);

  return (
    <footer className="glass-strong min-h-16 sm:h-[76px] mx-3 mb-2 mt-1 rounded-[28px] px-3 sm:px-5 py-2 sm:py-0 flex items-center gap-2 sm:gap-4 shrink-0 z-20 min-w-0 text-ink-primary">
      {track ? (
        <>
          {/* Left: track info */}
          <div
            className="flex items-center gap-2 sm:gap-3 w-2/5 sm:w-[30%] lg:w-[28%] min-w-0 cursor-pointer"
            onClick={openSheet}
            title="Open Now Playing"
          >
            <img src={track.thumbnail} alt="" className="w-12 h-12 sm:w-14 sm:h-14 rounded-[10px] ring-1 ring-black/5 shadow-card object-cover shrink-0" />
            {actuallyPlaying && (
              <span className="eq text-brand shrink-0" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div
                className="min-w-0 text-xs sm:text-sm font-medium truncate hover:underline cursor-pointer"
                title={track.title}
              >
                {track.title}
              </div>
              <div
                className="min-w-0 text-[10px] sm:text-xs text-ink-secondary truncate hover:underline hover:text-ink-primary cursor-pointer"
                title={track.artist}
              >
                {track.artist}
              </div>
            </div>
            <button
              className={`inline-flex btn-icon !p-2 shrink-0 ${liked.some((t) => t.id === track.id) ? "!text-brand" : "text-ink-secondary hover:text-brand"}`}
              aria-label={liked.some((t) => t.id === track.id) ? "Remove from Liked Songs" : "Save to your Liked Songs"}
              aria-pressed={liked.some((t) => t.id === track.id)}
              onClick={(e) => {
                e.stopPropagation();
                toggleLike(track);
              }}
            >
              <HeartIcon className="text-base" />
            </button>
          </div>

          {/* Center: full controls (md+) */}
          <div className="flex-1 hidden md:flex flex-col items-center gap-1 max-w-[40%]">
            <div className="flex items-center gap-4 lg:gap-5 text-ink-secondary">
              <button
                className={`btn-icon !p-1.5 relative ${shuffle && !inJam ? "!text-brand" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                aria-label="Shuffle"
                aria-pressed={shuffle}
                title={inJam ? "Shuffle is for your personal queue" : "Shuffle"}
                disabled={inJam}
                onClick={toggleShuffle}
              >
                <ShuffleIcon className="text-base" />
                {shuffle && !inJam && <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-brand" />}
              </button>
              <button
                className="btn-icon !p-1 disabled:opacity-40"
                aria-label="Previous"
                disabled={inJam ? !hostCanControl : personalIdx <= 0}
                onClick={doPrev}
              >
                <SkipPrevIcon className="text-xl" />
              </button>
              <button
                className="btn-circle-lg w-9 h-9 disabled:opacity-40"
                aria-label={isPlaying ? "Pause" : "Play"}
                onClick={actuallyPaused ? doPlay : doPause}
              >
                {actuallyPaused ? <PlayIcon className="text-lg ml-0.5" /> : <PauseIcon className="text-lg" />}
              </button>
              <button
                className="btn-icon !p-1 disabled:opacity-40"
                aria-label="Next"
                onClick={doNext}
              >
                <SkipNextIcon className="text-xl" />
              </button>
              <button
                className={`btn-icon !p-1.5 relative ${repeatMode !== "off" && !inJam ? "!text-brand" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                aria-label="Repeat"
                aria-pressed={repeatMode !== "off"}
                title={inJam ? "Repeat is for your personal queue" : `Repeat: ${repeatMode}`}
                disabled={inJam}
                onClick={cycleRepeat}
              >
                <RepeatIcon className="text-base" />
                {repeatMode === "one" && !inJam && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-brand text-white text-[8px] font-bold flex items-center justify-center">1</span>
                )}
                {repeatMode === "all" && !inJam && <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-brand" />}
              </button>
            </div>

            <div className="flex items-center gap-2 w-full">
              <span ref={desktopTimeRef} className="text-[11px] tabular-nums text-ink-secondary w-10 text-right">{fmt(liveMs)}</span>
              <input
                ref={desktopSeekRef}
                type="range"
                className="spotify flex-1"
                min={0}
                max={dur || 100}
                defaultValue={Math.min(liveMs, dur)}
                disabled={!hostCanControl}
                style={{
                  ["--track" as any]: `linear-gradient(to right, #fa2d48 ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%, #dcdce3 ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%)`,
                  ["--thumb" as any]: "#fff",
                } as React.CSSProperties}
                onPointerDown={() => {
                  if (hostCanControl) setSeeking(true);
                }}
                onChange={(e) => {
                  if (!hostCanControl) return;
                  setSeekPreview(Number(e.target.value));
                }}
                onPointerUp={() => {
                  if (!hostCanControl) return;
                  const ms = seekPreview ?? liveMs;
                  commitSeek(ms);
                  setSeekPreview(null);
                  setSeeking(false);
                }}
                onPointerCancel={() => {
                  setSeekPreview(null);
                  setSeeking(false);
                }}
                aria-label="Seek"
              />
              <span ref={desktopDurRef} className="text-[11px] tabular-nums text-ink-secondary w-10">{fmt(dur)}</span>
            </div>
            {audioError && (
              <div className="text-[10px] text-brand">{audioError}</div>
            )}
            {!audioError && playIntent && readyState >= 2 && !actuallyPlaying && (
              <button
                className="text-[10px] text-brand underline"
                onClick={() => audioRef?.play().catch(() => {})}
              >
                {inJam ? "Tap to sync audio" : "Tap to enable audio"}
              </button>
            )}
          </div>

          {/* Center: mobile compact (<md) */}
          <div className="flex md:hidden flex-1 flex-col items-stretch justify-center min-w-0 gap-1">
            <div className="flex items-center gap-2">
              <button
                className={`btn-icon !p-1.5 relative shrink-0 ${shuffle && !inJam ? "!text-brand" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                aria-label="Shuffle"
                aria-pressed={shuffle}
                disabled={inJam}
                onClick={toggleShuffle}
              >
                <ShuffleIcon className="text-sm" />
              </button>
              <button
                className="btn-icon !p-1 disabled:opacity-40 shrink-0"
                aria-label="Previous"
                disabled={inJam ? !hostCanControl : personalIdx <= 0}
                onClick={doPrev}
              >
                <SkipPrevIcon className="text-base" />
              </button>
              <button
                className="btn-circle-lg w-8 h-8 disabled:opacity-40 shrink-0 mx-auto"
                aria-label={isPlaying ? "Pause" : "Play"}
                onClick={actuallyPaused ? doPlay : doPause}
              >
                {actuallyPaused ? <PlayIcon className="text-base ml-0.5" /> : <PauseIcon className="text-base" />}
              </button>
              <button
                className="btn-icon !p-1 disabled:opacity-40 shrink-0"
                aria-label="Next"
                onClick={doNext}
              >
                <SkipNextIcon className="text-base" />
              </button>
<div ref={mobileTimeRef} className="text-[10px] tabular-nums text-ink-secondary shrink-0 ml-1">
                {fmt(liveMs)} / <span ref={mobileDurRef} className="tabular-nums">{fmt(dur)}</span>
              </div>
            </div>
            <input
              ref={mobileSeekRef}
              type="range"
              className="spotify w-full"
              min={0}
              max={dur || 100}
              defaultValue={Math.min(liveMs, dur)}
              disabled={!hostCanControl}
              style={{
                ["--track" as any]: `linear-gradient(to right, #fa2d48 ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%, #dcdce3 ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%)`,
                ["--thumb" as any]: "#fff",
              } as React.CSSProperties}
              onPointerDown={() => {
                if (hostCanControl) setSeeking(true);
              }}
              onChange={(e) => {
                if (!hostCanControl) return;
                setSeekPreview(Number(e.target.value));
              }}
              onPointerUp={() => {
                if (!hostCanControl) return;
                const ms = seekPreview ?? liveMs;
                commitSeek(ms);
                setSeekPreview(null);
                setSeeking(false);
              }}
              onPointerCancel={() => {
                setSeekPreview(null);
                setSeeking(false);
              }}
              aria-label="Seek"
            />
{audioError && <div className="text-[10px] text-brand text-center">{audioError}</div>}
              {!audioError && playIntent && readyState >= 2 && !actuallyPlaying && (
                <button
                  className="text-[10px] text-brand underline text-center"
                  onClick={() => audioRef?.play().catch(() => {})}
                >
                  {inJam ? "Tap to sync audio" : "Tap to enable audio"}
                </button>
              )}
          </div>

          {/* Right: queue + volume */}
          <div className="flex items-center justify-end gap-1 sm:gap-2 w-1/5 sm:w-[30%] lg:w-[28%] shrink-0">
            <div ref={queueWrapRef} className="relative">
              <button
                className="btn-icon !p-2 text-ink-secondary hover:text-ink-primary"
                aria-label="Now playing view"
                aria-expanded={queueOpen}
                onClick={() => setQueueOpen((o) => !o)}
              >
                <QueueIcon className="text-base" />
              </button>
              {queueOpen && (
                <div className="glass-strong absolute right-0 bottom-12 w-72 sm:w-80 max-h-96 overflow-y-auto rounded-[24px] p-2">
                  <div className="px-2 py-1 text-xs uppercase tracking-wider text-ink-secondary font-semibold">
                    {inJam ? "Jam queue" : "Playing next"}
                  </div>
                  <ol className="space-y-1 text-sm">
                    {(inJam ? (room?.queue ?? []) : personalQueue).map((t, i) => {
                      const isCurrent = inJam
                        ? t.id === room?.currentTrackId
                        : i === personalIdx;
                      return (
                        <li
                          key={`${t.id}-${i}`}
                          className={`flex items-center gap-2 rounded-[14px] px-2 py-1.5 ${
                            isCurrent ? "bg-brand/10" : ""
                          }`}
                        >
                          <img src={t.thumbnail} alt="" className="w-9 h-9 rounded object-cover" />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`min-w-0 truncate text-sm ${isCurrent ? "text-brand" : ""}`}
                              title={t.title}
                            >
                              {t.title}
                            </div>
                            <div
                              className="min-w-0 truncate text-[10px] text-ink-secondary"
                              title={t.artist}
                            >
                              {t.artist}
                            </div>
                          </div>
                          {isCurrent && <span className="text-brand text-xs">▶</span>}
                          {!inJam && !isCurrent && (
                            <button
                              className="text-ink-secondary hover:text-ink-primary text-xs"
                              onClick={() => personalRemove(i)}
                              title="Remove"
                            >
                              ✕
                            </button>
                          )}
                          {inJam && isHost && !isCurrent && (
                            <button
                              className="text-ink-secondary hover:text-brand text-xs shrink-0"
                              onClick={() => removeFromQueue(t.id)}
                              title="Remove from queue"
                              aria-label={`Remove ${t.title}`}
                            >
                              ✕
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {!inJam && personalQueue.length > 0 && (
                    <button
                      className="mt-2 w-full text-xs text-ink-secondary hover:text-ink-primary py-1"
                      onClick={() => personalClear()}
                    >
                      Clear queue
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              className="hidden sm:inline-flex btn-icon !p-2"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? <MuteIcon className="text-base" /> : <VolumeIcon className="text-base" />}
            </button>
            <input
              type="range"
              className="hidden sm:inline-block spotify w-24"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : vol}
              onChange={(e) => setVol(Number(e.target.value))}
              style={{
                ["--track" as any]: `linear-gradient(to right, #fa2d48 ${(muted ? 0 : vol) * 100}%, #dcdce3 ${(muted ? 0 : vol) * 100}%)`,
              } as React.CSSProperties}
              aria-label="Volume"
            />
          </div>
        </>
      ) : (
        <div className="text-ink-secondary text-xs sm:text-sm">Pick a song to start playing.</div>
      )}

      {/* Expanded Now Playing sheet (Apple Music style full player) */}
      {sheetOpen &&
        track &&
        createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-label="Now Playing">
          <div
            className={`absolute inset-0 bg-black/50 backdrop-blur-sm ${sheetClosing ? "anim-fade-out" : "anim-fade-in"}`}
            onClick={() => closeSheet()}
          />
          <div className="relative min-h-full flex items-start sm:items-center justify-center p-3 sm:p-6">
            <div
              className={`glass-strong w-full max-w-2xl rounded-[32px] p-5 sm:p-8 my-auto text-ink-primary cursor-pointer ${
                sheetClosing ? "anim-sheet-out" : "anim-sheet-in"
              }`}
              onClick={() => {
                if (artSwipedRef.current) {
                  artSwipedRef.current = false;
                  return;
                }
                closeSheet();
              }}
            >
              <div className="flex items-center justify-between mb-5">
                <span className="w-16" />
                <span className="text-[11px] uppercase tracking-[0.18em] font-bold text-ink-secondary">
                  Now Playing
                </span>
                <button
                  className="glass-chip w-16 h-9 rounded-full text-sm font-semibold shrink-0 active:scale-95 transition"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeSheet();
                  }}
                >
                  Done
                </button>
              </div>

              <div
                className="relative mx-auto w-full max-w-[340px] cursor-grab active:cursor-grabbing"
                style={{ touchAction: "pan-y" }}
                onPointerDown={artDown}
                onPointerMove={artMove}
                onPointerUp={artEnd}
                onPointerCancel={artEnd}
              >
                {artView === 0 && (
                  <img
                    key={track.id}
                    src={track.thumbnail}
                    alt=""
                    className="w-full aspect-square object-cover rounded-[20px] shadow-popover ring-1 ring-black/10 dark:ring-white/10 anim-art-in"
                  />
                )}
                {artView === 1 && (
                  <div className="aspect-square rounded-[20px] bg-white/40 dark:bg-white/10 ring-1 ring-black/10 dark:ring-white/10 shadow-card flex flex-col items-center justify-center text-center px-6 py-6 overflow-hidden">
                    {lyricsLoading ? (
                      <p className="text-sm text-ink-secondary">Loading lyrics…</p>
                    ) : !lyricsData || lyricsData.lines.length === 0 ? (
                      <p className="text-ink-secondary text-[15px]">Lyrics not available for this song.</p>
                    ) : (
                      (() => {
                        const from = Math.max(0, activeLyricIdx - 1);
                        return lyricsData.lines.slice(from, from + 5).map((line, relIdx) => {
                          const idx = from + relIdx;
                          const words = line.text.split(/\s+/).filter(Boolean);
                          const lineStart = line.timeMs ?? 0;
                          const nextLine = lyricsData.lines[idx + 1];
                          const nextTime =
                            nextLine?.timeMs ??
                            (track.durationSec ? track.durationSec * 1000 : lineStart + 5000);
                          const spanMs = Math.max(0, nextTime - lineStart);
                          const totalChars =
                            words.reduce((a, w) => a + w.length + 1, 0) || 1;
                          let acc = 0;
                          const starts = words.map((w) => {
                            const s = lineStart + (spanMs * acc) / totalChars;
                            acc += w.length + 1;
                            return s;
                          });
                          const isActiveLine = idx === activeLyricIdx;
                          return (
                            <p key={idx} className="leading-snug">
                              {words.map((w, wi) => {
                                const isCurrentWord =
                                  lyricsData.synced &&
                                  liveMs >= starts[wi] &&
                                  (wi === words.length - 1
                                    ? liveMs < nextTime
                                    : liveMs < starts[wi + 1]);
                                const sung =
                                  lyricsData.synced && line.timeMs != null && liveMs >= starts[wi];
                                return (
                                  <span
                                    key={wi}
                                    className={
                                      isCurrentWord
                                        ? "text-brand font-bold text-[26px]"
                                        : sung
                                          ? "text-ink-primary font-semibold text-[20px]"
                                          : isActiveLine
                                            ? "text-ink-primary/60 text-[20px]"
                                            : lyricsData.synced
                                              ? "text-ink-primary/45 text-[17px]"
                                              : "text-ink-primary/70 text-[17px]"
                                    }
                                  >
                                    {w}
                                    {wi < words.length - 1 ? " " : ""}
                                  </span>
                                );
                              })}
                            </p>
                          );
                        });
                      })()
                    )}
                  </div>
                )}
                {artView === 2 && (
                  <div className="relative aspect-square w-full">
                    <div
                      className="absolute inset-0 rounded-full shadow-popover anim-spin-slow"
                      style={{
                        background:
                          "repeating-radial-gradient(circle at center, #17171c 0px, #17171c 3px, #24242b 4px, #101014 6px)",
                        animationPlayState: actuallyPlaying ? "running" : "paused",
                      }}
                    >
                      <div
                        className="absolute inset-0 rounded-full"
                        style={{
                          background:
                            "conic-gradient(from 210deg, transparent 0deg, rgba(255,255,255,0.16) 40deg, transparent 90deg, transparent 180deg, rgba(255,255,255,0.08) 230deg, transparent 280deg)",
                        }}
                      />
                      <div className="absolute inset-[16%] rounded-full border border-white/10" />
                      <div className="absolute inset-[24%] rounded-full border border-white/10" />
                      <img
                        src={track.thumbnail}
                        alt=""
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[38%] aspect-square object-cover rounded-full ring-4 ring-black/40"
                      />
                      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-black ring-2 ring-white/60" />
                    </div>
                  </div>
                )}
              </div>
              <div
                className="flex items-center justify-center gap-1.5 mt-3"
                onClick={(e) => e.stopPropagation()}
              >
                {[0, 1, 2].map((i) => (
                  <button
                    key={i}
                    aria-label={i === 0 ? "Show artwork" : i === 1 ? "Show lyrics" : "Show disc"}
                    onClick={() => setArtView(i)}
                    className={`rounded-full transition-all ${
                      artView === i ? "w-5 h-2 bg-brand" : "w-2 h-2 bg-ink-tertiary/60"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-start justify-between gap-3 mt-5 max-w-[340px] mx-auto w-full">
                <div className="min-w-0">
                  <div className="text-lg font-bold truncate" title={track.title}>
                    {track.title}
                  </div>
                  <div className="text-sm text-ink-secondary truncate" title={track.artist}>
                    {track.artist}
                  </div>
                </div>
                <button
                  className={`btn-icon !p-2 shrink-0 ${liked.some((t) => t.id === track.id) ? "!text-brand" : "text-ink-secondary hover:text-brand"}`}
                  aria-label={liked.some((t) => t.id === track.id) ? "Remove from Liked Songs" : "Save to Liked Songs"}
                  aria-pressed={liked.some((t) => t.id === track.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleLike(track);
                  }}
                >
                  <HeartIcon className="text-xl" />
                </button>
              </div>

              <div className="max-w-[420px] mx-auto w-full mt-4" onClick={(e) => e.stopPropagation()}>
                <input
                  ref={sheetSeekRef}
                  type="range"
                  className="spotify w-full"
                  min={0}
                  max={dur || 100}
                  value={Math.min(seekPreview ?? liveMs, dur || 0)}
                  disabled={!hostCanControl}
                  style={
                    {
                      ["--track" as any]: `linear-gradient(to right, #fa2d48 ${progress}%, #dcdce3 ${progress}%)`,
                      ["--thumb" as any]: "#fff",
                    } as React.CSSProperties
                  }
                  onPointerDown={() => {
                    if (hostCanControl) setSeeking(true);
                  }}
                  onChange={(e) => {
                    if (!hostCanControl) return;
                    setSeekPreview(Number(e.target.value));
                  }}
                  onPointerUp={() => {
                    if (!hostCanControl) return;
                    commitSeek(seekPreview ?? liveMs);
                    setSeekPreview(null);
                    setSeeking(false);
                  }}
                  onPointerCancel={() => {
                    setSeekPreview(null);
                    setSeeking(false);
                  }}
                  aria-label="Seek"
                />
                <div className="flex justify-between text-xs text-ink-secondary tabular-nums mt-1">
                  <span ref={sheetTimeRef}>{fmt(liveMs)}</span>
                  <span ref={sheetDurRef}>{fmt(dur)}</span>
                </div>
                {audioError && <div className="text-xs text-brand text-center mt-1">{audioError}</div>}
              </div>

              <div
                className="flex items-center justify-center gap-5 sm:gap-7 mt-4 text-ink-secondary"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  className={`btn-icon !p-2 relative ${shuffle && !inJam ? "!text-brand" : "hover:text-ink-primary"} disabled:opacity-40`}
                  aria-label="Shuffle"
                  aria-pressed={shuffle}
                  title={inJam ? "Shuffle is for your personal queue" : "Shuffle"}
                  disabled={inJam}
                  onClick={toggleShuffle}
                >
                  <ShuffleIcon className="text-lg" />
                  {shuffle && !inJam && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-brand" />
                  )}
                </button>
                <button
                  className="btn-icon !p-2 disabled:opacity-40"
                  aria-label="Previous"
                  disabled={inJam ? !hostCanControl : personalIdx <= 0}
                  onClick={doPrev}
                >
                  <SkipPrevIcon className="text-2xl" />
                </button>
                <button
                  className="btn-circle-lg w-14 h-14 disabled:opacity-40"
                  aria-label={isPlaying ? "Pause" : "Play"}
                  onClick={actuallyPaused ? doPlay : doPause}
                >
                  {actuallyPaused ? <PlayIcon className="text-2xl ml-0.5" /> : <PauseIcon className="text-2xl" />}
                </button>
                <button
                  className="btn-icon !p-2 disabled:opacity-40"
                  aria-label="Next"
                  disabled={inJam ? !hostCanControl : false}
                  onClick={doNext}
                >
                  <SkipNextIcon className="text-2xl" />
                </button>
                <button
                  className={`btn-icon !p-2 relative ${repeatMode !== "off" && !inJam ? "!text-brand" : "hover:text-ink-primary"} disabled:opacity-40`}
                  aria-label="Repeat"
                  aria-pressed={repeatMode !== "off"}
                  title={inJam ? "Repeat is for your personal queue" : `Repeat: ${repeatMode}`}
                  disabled={inJam}
                  onClick={cycleRepeat}
                >
                  <RepeatIcon className="text-lg" />
                  {repeatMode === "one" && !inJam && (
                    <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-brand text-white text-[8px] font-bold flex items-center justify-center">1</span>
                  )}
                  {repeatMode === "all" && !inJam && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-brand" />
                  )}
                </button>
              </div>

            </div>
          </div>
        </div>,
        document.body,
      )}
    </footer>
  );
}
import React from "react";
import { createPortal } from "react-dom";
import { useJamStore } from "../lib/store";
import { useNavigate } from "react-router-dom";
import { apiOrigin } from "../lib/config";
import { getJioSaavnArtist, searchJioSaavnArtists } from "../lib/jiosaavn";
import { registerMediaHandlers, syncMediaNowPlaying } from "../lib/mediaControls";
import { useDock, flipFrom, slideFrom } from "../lib/dock";
import { ART_SPRING_MS, artEasing, pressProps } from "../lib/motion";
import { postDock } from "../lib/nativeDock";
import { extractArtworkGradient, fallbackGradient } from "../lib/artColors";
import { qualityOf } from "../lib/quality";
import { downloadTrack, getDownload } from "../lib/downloads";
import { Share } from "@capacitor/share";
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
  DownloadIcon,
  CheckIcon,
} from "./icons";

function fmt(ms: number) {
  if (!ms || !isFinite(ms)) return "0:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

type LyricsData = {
  synced: boolean;
  lines: { timeMs: number | null; text: string }[];
};

type AboutInfo = {
  id: string;
  name: string;
  thumbnail: string;
  followers?: string;
  verified?: boolean;
  bio?: string;
};

// Direct LRCLIB lookup (free, no key): lets lyrics load even when
// our own backend is unreachable (APK on mobile data, PC server off).
// Tries exact matches in parallel, then LRCLIB fuzzy search.
function lyricsDataFromLrcLib(data: any): LyricsData | null {
  const syncedRaw = typeof data?.syncedLyrics === "string" ? data.syncedLyrics.trim() : "";
  if (syncedRaw) {
    const lines: { timeMs: number | null; text: string }[] = [];
    for (const rawLine of syncedRaw.split("\n")) {
      const m = rawLine.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/);
      if (!m) continue;
      const ms = Math.round(parseFloat(`0.${m[3] ?? "0"}`) * 1000);
      const text = m[4].trim();
      if (text) lines.push({ timeMs: (Number(m[1]) * 60 + Number(m[2])) * 1000 + ms, text });
    }
    if (lines.length > 0) return { synced: true, lines };
  }
  const plainRaw = typeof data?.plainLyrics === "string" ? data.plainLyrics.trim() : "";
  if (plainRaw) {
    const lines = plainRaw
      .split("\n")
      .map((text: string) => text.trim())
      .filter(Boolean)
      .map((text: string) => ({ timeMs: null, text }));
    if (lines.length > 0) return { synced: false, lines };
  }
  return null;
}

async function fetchLyricsDirect(
  artist: string,
  title: string,
  durationSec?: number,
): Promise<LyricsData | null> {
  const firstSegment = (s: string) => s.split("|")[0].trim();
  const stripBrackets = (s: string) =>
    s
      .split("|")[0]
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const cleanTitle = stripBrackets(title);
  const firstArtist = (artist || "").split(",")[0].trim();
  const candidates: Array<{ artist_name: string; track_name: string }> = [];
  const seen = new Set<string>();
  const add = (a: string, t: string) => {
    const k = `${a.toLowerCase()}|${t.toLowerCase()}`;
    if (a && t && !seen.has(k)) {
      seen.add(k);
      candidates.push({ artist_name: a, track_name: t });
    }
  };
  add(firstArtist, cleanTitle);
  add(artist, cleanTitle);
  const cleanWords = cleanTitle.split(/\s+/).filter(Boolean);
  for (const len of [2, 1, 3]) {
    if (cleanWords.length > len) {
      add(
        cleanWords.slice(-len).join(" "),
        cleanWords.slice(0, -len).join(" "),
      );
    }
  }
  const secondSegArtist = title.split("|")[1]?.split(",")[0]?.trim();
  if (secondSegArtist) {
    const esc = secondSegArtist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const titleForSeg = cleanTitle.replace(new RegExp(`\\s+${esc}$`, "i"), "").trim();
    add(secondSegArtist, titleForSeg || cleanTitle);
  }
  add(firstArtist, firstSegment(title));
  add(artist, firstSegment(title));
  if (cleanTitle.includes(" - ")) add(firstArtist, cleanTitle.split(" - ")[0].trim());

  const fetchGet = async (c: { artist_name: string; track_name: string }) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const params = new URLSearchParams({
        artist_name: c.artist_name,
        track_name: c.track_name,
      });
      const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
        signal: ctrl.signal,
      });
      if (!res.ok) return null;
      return lyricsDataFromLrcLib(await res.json());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  // Exact matches in parallel (was sequential: up to ~7 x 8s of
  // "Loading lyrics…" before the backend fallback even started).
  const exact = await Promise.all(candidates.map(fetchGet));
  const syncedHit = exact.find((v) => v?.synced);
  if (syncedHit) return syncedHit;
  // Keep the plain hit as a last resort: search first, because it
  // may find a synced version of the same song.
  const plainHit = exact.find(Boolean);

  // Fuzzy search fallback: exact match fails whenever the stored
  // title/artist pair differs at all (YouTube clutter, suffixes).
  const queries = [
    `${firstArtist} ${cleanTitle}`.trim(),
    cleanTitle,
  ].filter((q, i, arr) => q && arr.indexOf(q) === i);
  let searchPlainHit: LyricsData | null = null;
  for (const q of queries) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      let res: Response;
      try {
        const params = new URLSearchParams({ q });
        res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data: any = await res.json();
      const items: any[] = Array.isArray(data) ? data : [];
      const withLyrics = items
        .map((it) => ({ it, lyrics: lyricsDataFromLrcLib(it) }))
        .filter((x) => x.lyrics);
      const syncedOnes = withLyrics.filter((x) => x.lyrics?.synced);
      if (syncedOnes.length > 0) {
        if (durationSec && durationSec > 0) {
          let best = syncedOnes[0];
          let bestDiff = Infinity;
          for (const x of syncedOnes) {
            const d = typeof x.it?.duration === "number" ? Math.abs(x.it.duration - durationSec) : Infinity;
            if (d < bestDiff) {
              bestDiff = d;
              best = x;
            }
          }
          if (bestDiff <= 20) return best.lyrics;
        }
        return syncedOnes[0].lyrics;
      }
      if (withLyrics.length > 0 && !searchPlainHit) {
        searchPlainHit = withLyrics[0].lyrics;
      }
    } catch {
      continue;
    }
  }
  return plainHit ?? searchPlainHit;
}

// Wavy seek bar (Spotify lock-screen style): the straight track
// stays put, but the already-played portion is an animated sine
// wave that keeps undulating while the song plays. Pointer drag
// scrubs with a live preview (onScrub), release commits the seek
// (onCommit). Keyboard arrows seek ±5s.
function WaveSeek({
  valueMs,
  durMs,
  disabled,
  playing,
  getValueMs,
  onScrub,
  onCommit,
}: {
  valueMs: number;
  durMs: number;
  disabled?: boolean;
  playing?: boolean;
  // Live position reader (audio element) so the wave and thumb can
  // update directly in rAF at the display's native refresh rate
  // (60–144Hz) instead of through React state.
  getValueMs?: () => number;
  onScrub: (ms: number | null) => void;
  onCommit: (ms: number) => void;
}) {
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const scrubbingRef = React.useRef(false);
  const pathRef = React.useRef<SVGPathElement | null>(null);
  const bgLineRef = React.useRef<SVGLineElement | null>(null);
  const thumbRef = React.useRef<HTMLDivElement | null>(null);
  const phaseRef = React.useRef(0);
  const progressRef = React.useRef(0);
  const playingRef = React.useRef(!!playing);
  const durMsRef = React.useRef(durMs);
  const getValueRef = React.useRef(getValueMs);
  playingRef.current = !!playing;
  durMsRef.current = durMs;
  getValueRef.current = getValueMs;
  const progress = durMs > 0 ? Math.max(0, Math.min(1, valueMs / durMs)) : 0;
  progressRef.current = progress;
  const endX = progress * 100;
  // Straight played line, with a small wave only in the stretch
  // just behind the playhead (Spotify lock-screen style).
  const buildPath = (end: number, phase: number) => {
    if (end <= 0.5) return "";
    const waveStart = Math.max(0, end - 16);
    let d = `M0 12`;
    if (waveStart > 0) d += ` L${waveStart.toFixed(1)} 12`;
    const seg = Math.max(0.1, end - waveStart);
    for (let x = waveStart; x <= end; x += 1.5) {
      const u = Math.min(1, (x - waveStart) / seg);
      const y = 12 + 3.4 * Math.sin(Math.PI * u) * Math.sin(x * 0.9 - phase);
      d += ` L${x.toFixed(1)} ${y.toFixed(2)}`;
    }
    d += ` L${end.toFixed(1)} 12`;
    return d;
  };
  const playedPath = buildPath(endX, 0);
  // Display-refresh loop written as direct DOM attribute updates —
  // no React re-renders, so it tracks 60/90/120/144Hz panels natively.
  React.useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (playingRef.current) phaseRef.current += dt * 0.02;
      let end = progressRef.current * 100;
      const getValue = getValueRef.current;
      if (getValue && !scrubbingRef.current && durMsRef.current > 0) {
        end = Math.max(0, Math.min(100, (getValue() / durMsRef.current) * 100));
      }
      if (pathRef.current) pathRef.current.setAttribute("d", buildPath(end, phaseRef.current));
      if (bgLineRef.current) bgLineRef.current.setAttribute("x1", end.toFixed(2));
      if (thumbRef.current) thumbRef.current.style.left = `${end}%`;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fracFromEvent = (e: React.PointerEvent) => {
    const r = barRef.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return 0;
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };
  return (
    <div
      ref={barRef}
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(durMs)}
      aria-valuenow={Math.round(valueMs)}
      aria-valuetext={fmt(valueMs)}
      tabIndex={disabled ? -1 : 0}
      className={`relative h-10 flex items-center gap-[2px] outline-none rounded-full ${
        disabled ? "opacity-40 pointer-events-none" : "cursor-pointer"
      }`}
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        if (disabled) return;
        scrubbingRef.current = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        onScrub(fracFromEvent(e) * durMs);
      }}
      onPointerMove={(e) => {
        if (!scrubbingRef.current || disabled) return;
        onScrub(fracFromEvent(e) * durMs);
      }}
      onPointerUp={(e) => {
        if (!scrubbingRef.current) return;
        scrubbingRef.current = false;
        if (!disabled) onCommit(fracFromEvent(e) * durMs);
      }}
      onPointerCancel={() => {
        scrubbingRef.current = false;
        onScrub(null);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          onCommit(Math.min(durMs, valueMs + 5000));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          onCommit(Math.max(0, valueMs - 5000));
        }
      }}
    >
      <svg
        className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-[26px] pointer-events-none"
        viewBox="0 0 100 24"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line
          ref={bgLineRef}
          x1={endX}
          y1="12"
          x2="100"
          y2="12"
          stroke="rgba(120,120,128,0.3)"
          strokeWidth="2.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
            ref={pathRef}
            d={playedPath}
            fill="none"
            stroke="#0066FF"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
      </svg>
      <div
        ref={thumbRef}
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.08] dark:ring-white/20 pointer-events-none"
        style={{ left: `${progress * 100}%` }}
      />
    </div>
  );
}

// iOS WebKit can report a bogus duration for some files (Infinity, NaN,
// or a few milliseconds when it misreads the MP3 header / the
// app-scheme response). A tiny duration made the seek bar sit full at
// 0:00 / 0:00 and made Play restart the song. Treat anything under 1 s
// as "unknown" so callers fall back to the track's known length.
function audioDurSec(a: HTMLAudioElement | null | undefined): number {
  if (!a) return 0;
  const d = a.duration;
  return isFinite(d) && d >= 1 ? d : 0;
}

// Shared-element "flight" for the artwork (Apple Music open/close):
// a fixed clone sits at the destination rect and is animated from the
// source rect with a transform, so it stays on the compositor.
function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
function flyArtwork(
  src: string,
  from: DOMRect,
  to: DOMRect,
  _fromRadius: number,
  toRadius: number,
  duration: number,
  onDone: () => void,
): void {
  if (!src || from.width < 2 || to.width < 2) {
    onDone();
    return;
  }
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  Object.assign(img.style, {
    position: "fixed",
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
    objectFit: "cover",
    zIndex: "80",
    pointerEvents: "none",
    transformOrigin: "0 0",
    willChange: "transform",
    borderRadius: `${toRadius}px`,
    boxShadow: "0 14px 36px rgba(0,0,0,0.22)",
  } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(img);
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  const anim = img.animate(
    [
      // transform only: animating border-radius forces a main-thread
      // repaint every frame on Android (the "laggy open" there).
      { transform: `translate3d(${from.left - to.left}px, ${from.top - to.top}px, 0) scale(${sx}, ${sy})` },
      { transform: "none" },
    ],
    { duration, easing: artEasing(), fill: "both" },
  );
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onDone();
    // one frame later so the real artwork is painted before the clone goes
    requestAnimationFrame(() => img.remove());
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
  window.setTimeout(finish, duration + 250);
}

// Mini-player track change: the new art / title slide in from the left
// with a fade while the old content ghosts out to the right.
function slideInFromLeft(el: HTMLElement | null, delay = 0): void {
  if (!el || prefersReducedMotion()) return;
  try {
    el.animate(
      [
        { opacity: 0, transform: "translate3d(-16px, 0, 0)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 460, delay, easing: artEasing(), fill: "backwards" },
    );
  } catch {
    /* ignore */
  }
}
function ghostOutRight(node: HTMLElement, rect: DOMRect, ms = 260): void {
  if (rect.width < 1 || prefersReducedMotion()) return;
  node.setAttribute("aria-hidden", "true");
  Object.assign(node.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
    zIndex: "59",
    pointerEvents: "none",
  } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(node);
  let anim: Animation;
  try {
    anim = node.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translate3d(16px, 0, 0)" },
      ],
      { duration: ms, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "both" },
    );
  } catch {
    node.remove();
    return;
  }
  const kill = () => node.remove();
  anim.onfinish = kill;
  anim.oncancel = kill;
  window.setTimeout(kill, ms + 150);
}

export default function NowPlayingBar() {
  // Dock minimise is applied straight to the DOM (data-dock-min + CSS),
  // never through React state: re-rendering this big component on every
  // collapse/expand was the main-thread hitch on Android.
  const footerRef = React.useRef<HTMLElement | null>(null);
  const footerBgRef = React.useRef<HTMLSpanElement | null>(null);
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
  const personalPlayList = useJamStore((s) => s.personalPlayList);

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
  // Position state only needs 120 ms precision while the full player is
  // open (lyrics/karaoke). With it closed, the visible time labels are
  // written straight to the DOM by the rAF loop, so a 1 s state refresh
  // is enough - re-rendering this component 8x/s was a constant
  // main-thread load that made Android animations stutter.
  const sheetOpenRef = React.useRef(false);
  sheetOpenRef.current = sheetOpen;
  const [sheetClosing, setSheetClosing] = React.useState(false);
  // Spotify-style flow: player page -> lyrics preview card ->
  // full-screen karaoke lyrics; credits + about-the-artist below.
  const [lyricsFull, setLyricsFull] = React.useState(false);
  const [previewCollapsed, setPreviewCollapsed] = React.useState(false);
  // Swipe down hides the lyrics preview + about sections entirely,
  // leaving just artwork and controls.
  const [sectionsHidden, setSectionsHidden] = React.useState(true);
  const sectionDragRef = React.useRef<{ y: number; toggled: boolean } | null>(null);
  const [aboutInfo, setAboutInfo] = React.useState<AboutInfo | null>(null);
  const [aboutExpanded, setAboutExpanded] = React.useState(false);
  const [followedArtists, setFollowedArtists] = React.useState<string[]>([]);
  const aboutCacheRef = React.useRef(new Map<string, AboutInfo | null>());
  const nav = useNavigate();
  const [artView, setArtView] = React.useState(0);
  // Artwork flight between mini bar and full player.
  const miniArtRef = React.useRef<HTMLImageElement | null>(null);
  const miniArtMobileRef = React.useRef<HTMLImageElement | null>(null);
  const bigArtRef = React.useRef<HTMLDivElement | null>(null);
  const flyFromRef = React.useRef<DOMRect | null>(null);
  const [artFlying, setArtFlying] = React.useState(false);
  // Mobile mini-player content refs (track-change slide + morph FLIP).
  const mpArtRef = React.useRef<HTMLImageElement | null>(null);
  const mpInfoRef = React.useRef<HTMLDivElement | null>(null);
  // The mini-player artwork that is actually on screen (mobile pill vs
  // desktop footer) is the source of the open/close artwork flight.
  const getMiniArt = () => {
    const mob = miniArtMobileRef.current;
    if (mob && mob.getBoundingClientRect().width > 1) return mob;
    const desk = miniArtRef.current;
    if (desk && desk.getBoundingClientRect().width > 1) return desk;
    return mob ?? desk;
  };
  // Full-screen player sheet: finger-following drag-down dismiss and
  // blurred gradient sampled from the artwork colours.
  const sheetPanelRef = React.useRef<HTMLDivElement | null>(null);
  const sheetScrollRef = React.useRef<HTMLDivElement | null>(null);
  const sheetBackdropRef = React.useRef<HTMLDivElement | null>(null);
  const sheetDragRef = React.useRef<{
    id: number;
    x0: number;
    y0: number;
    dy: number;
    dragging: boolean;
  } | null>(null);
  const sheetDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const scroller = sheetScrollRef.current;
    if (scroller && scroller.scrollTop > 0) return;
    sheetDragRef.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      dy: 0,
      dragging: false,
    };
  };
  const sheetMove = (e: React.PointerEvent) => {
    const d = sheetDragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y0;
    const dx = e.clientX - d.x0;
    if (!d.dragging) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        sheetDragRef.current = null;
        return;
      }
      if (dy < -10) {
        sheetDragRef.current = null;
        return;
      }
      if (dy <= 8) return;
      d.dragging = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (sheetPanelRef.current) sheetPanelRef.current.style.transition = "none";
      if (sheetBackdropRef.current) sheetBackdropRef.current.style.transition = "none";
    }
    d.dy = Math.max(0, dy);
    if (sheetPanelRef.current) {
      sheetPanelRef.current.style.transform = `translate3d(0, ${d.dy}px, 0)`;
    }
    if (sheetBackdropRef.current) {
      sheetBackdropRef.current.style.opacity = String(
        Math.max(0.2, 1 - d.dy / (window.innerHeight || 1)),
      );
    }
  };
  const sheetUp = (e: React.PointerEvent) => {
    const d = sheetDragRef.current;
    if (!d || d.id !== e.pointerId) return;
    sheetDragRef.current = null;
    if (!d.dragging) return;
    const panel = sheetPanelRef.current;
    const bd = sheetBackdropRef.current;
    const H = window.innerHeight || 1;
    if (d.dy > H * 0.5) {
      if (panel) {
        panel.style.transition = "transform 240ms cubic-bezier(0.4, 0, 1, 1)";
        panel.style.transform = `translate3d(0, ${H}px, 0)`;
      }
      if (bd) {
        bd.style.transition = "opacity 200ms ease-in";
        bd.style.opacity = "0";
      }
      closeSheet();
      return;
    }
    // Less than half way: spring back to the top.
    if (panel) {
      panel.style.transition = "";
      panel.style.transform = "";
    }
    if (bd) {
      bd.style.transition = "";
      bd.style.opacity = "";
    }
  };
  // Direction of the last cover/disc change (for the morph animation).
  // Which view we came from, captured at the moment artView changes
  // (not in an effect, so later re-renders can't restart the slide).
  const artAnimRef = React.useRef({ view: 0, from: 0 });
  if (artAnimRef.current.view !== artView) {
    artAnimRef.current = { view: artView, from: artAnimRef.current.view };
  }
  const artFrom = artAnimRef.current.from;
  // Cover slides in from the left (no rotation); the record rolls in from
  // the right with a spin. Disc -> disc+arm only swings the arm.
  const coverSlide = artView === 0 && artFrom !== 0 ? "anim-slide-from-left" : "";
  const discSlide = artView !== 0 && artFrom === 0 ? "anim-disc-roll-in" : "";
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
  };
  const artCancel = () => {
    artStartRef.current = null;
  };
  const artMove = (e: React.PointerEvent) => {
    const s = artStartRef.current;
    if (!s || s.disabled) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    // Horizontal swipes switch artwork / disc / disc+clamp views. Vertical
    // drags are handled by the sheet itself (finger-following dismiss).
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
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
    const mini = getMiniArt();
    if (mini && !prefersReducedMotion()) {
      flyFromRef.current = mini.getBoundingClientRect();
      setArtFlying(true);
    } else {
      flyFromRef.current = null;
    }
    sheetOpenRef.current = true;
    setSheetOpen(true);
    try {
      // A history entry so the system/browser back button lands here
      // first (close the sheet) instead of leaving the page/app.
      window.history.pushState({ drifieSheet: true }, "");
    } catch {
      /* ignore */
    }
  };
  // Set synchronously (state lags a render): guards against a second
  // close from the popstate that our own history.back() triggers - on
  // iOS it can arrive before React re-renders, which replayed the whole
  // close and flew the cover down a second time.
  const selfPopRef = React.useRef(false);
  const closeSheet = (popHistory = true) => {
    if (!sheetOpenRef.current || sheetClosingRef.current) return;
    sheetClosingRef.current = true;
    setSheetClosing(true);
    // Cover flies back into the mini-bar thumbnail (cover view only,
    // and only if the big artwork is still on screen).
    let closeDelay = 220;
    const big = bigArtRef.current;
    const mini = getMiniArt();
    if (artView === 0 && big && mini && track && !prefersReducedMotion()) {
      const from = big.getBoundingClientRect();
      const to = mini.getBoundingClientRect();
      if (from.bottom > 0 && from.top < window.innerHeight && to.width > 0) {
        setArtFlying(true);
        closeDelay = 380;
        flyArtwork(track.thumbnail, from, to, 16, 8, 420, () => {});
      }
    }
    window.setTimeout(() => {
      sheetOpenRef.current = false;
      setArtFlying(false);
      setSheetOpen(false);
      setSheetClosing(false);
      sheetClosingRef.current = false;
      if (popHistory) {
        try {
          selfPopRef.current = true;
          window.history.back();
        } catch {
          /* ignore */
        }
      }
    }, closeDelay);
  };
  React.useLayoutEffect(() => {
    if (!sheetOpen || sheetClosing) return;
    const from = flyFromRef.current;
    flyFromRef.current = null;
    if (!from) return;
    const big = bigArtRef.current;
    if (!big || !track || artView !== 0) {
      setArtFlying(false);
      return;
    }
    const to = big.getBoundingClientRect();
    flyArtwork(track.thumbnail, from, to, 8, 16, ART_SPRING_MS, () => setArtFlying(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetOpen]);
  // Other parts of the app (sidebar Now playing card) can open the
  // full player with a "drifie:open-player" event.
  const openSheetRef = React.useRef(openSheet);
  openSheetRef.current = openSheet;
  React.useEffect(() => {
    const onOpen = () => openSheetRef.current();
    window.addEventListener("drifie:open-player", onOpen);
    return () => window.removeEventListener("drifie:open-player", onOpen);
  }, []);
  const queueWrapRef = React.useRef<HTMLDivElement | null>(null);
  // The browser can fire the HTMLAudioElement `ended` event more than once
  // around the moment a new src is loaded. Track the last track we
  // advanced off of so a duplicate event doesn't re-advance the queue
  // (which would cause the next track to be skipped past).
  const lastEndedTrackIdRef = React.useRef<string | null>(null);
  // Throttle jam-mode error recovery so a persistently broken stream
  // does not hammer the resolver in a load-error loop.
  const lastJamErrorRetryRef = React.useRef(0);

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
      const labelMs = curDur > 0 ? Math.min(ms, curDur) : ms;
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
          `linear-gradient(to right, #0066FF ${pct}%, rgba(120,120,128,0.3) ${pct}%)`,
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
      const stateStep = sheetOpenRef.current ? 120 : 1000;
      if (labelMs - lastLabelMs > stateStep || lastLabelMs - labelMs > 120) {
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
      const labelMs = curDur > 0 ? Math.min(ms, curDur) : ms;
      const apply = (slider: HTMLInputElement | null, durEl: HTMLSpanElement | null, timeEl: HTMLSpanElement | null) => {
        if (slider && document.activeElement !== slider) slider.value = String(labelMs);
        if (durEl) durEl.textContent = fmt(curDur);
        if (timeEl) timeEl.textContent = fmt(labelMs);
      };
      const trackStyle = (slider: HTMLInputElement | null) => {
        if (!slider || seeking) return;
        slider.style.setProperty(
          "--track",
          `linear-gradient(to right, #0066FF ${pct}%, rgba(120,120,128,0.3) ${pct}%)`,
        );
      };
      trackStyle(desktopSeekRef.current);
      trackStyle(mobileSeekRef.current);
      trackStyle(sheetSeekRef.current);
      apply(desktopSeekRef.current, desktopDurRef.current, desktopTimeRef.current);
      apply(mobileSeekRef.current, mobileDurRef.current, mobileTimeRef.current);
      apply(sheetSeekRef.current, sheetDurRef.current, sheetTimeRef.current);
      const stateStep = sheetOpenRef.current ? 120 : 1000;
      if (labelMs - lastLabelMs > stateStep || lastLabelMs - labelMs > 120) {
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
      setLiveDur(audioDurSec(a) * 1000);
      setReadyState(a.readyState);
    };
    const onErr = () => {
      const code = a.error?.code;
      const msgs: Record<number, string> = {
        1: "Aborted", 2: "Network", 3: "Decode", 4: "Not supported",
      };
      setAudioError(msgs[code ?? -1] ?? `Audio ${code}`);
      // Personal mode: a stale/expired stream URL (old queue/history
      // entries) recovers automatically by re-resolving a fresh one.
      if (!room) {
        void useJamStore.getState()._syncPersonal().catch(() => {});
      } else if (Date.now() - lastJamErrorRetryRef.current > 8000) {
        // Jam mode: without this the element stays stuck on
        // "Not supported" until the next room_state broadcast, which
        // may never come. _syncAudio sees the broken src and
        // re-resolves a fresh URL (fresh JioSaavn CDN link first).
        lastJamErrorRetryRef.current = Date.now();
        const s = useJamStore.getState();
        if (s.room) void s._syncAudio(s.room).catch(() => {});
      }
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

  React.useEffect(() => {
    const clear = () => {
      if (selfPopRef.current && !sheetOpenRef.current) selfPopRef.current = false;
    };
    window.addEventListener("popstate", clear);
    return () => window.removeEventListener("popstate", clear);
  }, []);

  // Browser/Android back while the sheet is open: the pushed history
  // entry already popped, so close without popping again.
  React.useEffect(() => {
    if (!sheetOpen) return;
    const onPop = () => {
      if (selfPopRef.current) {
        selfPopRef.current = false;
        return;
      }
      closeSheet(false);
    };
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
  const lyricRefs = React.useRef<(HTMLParagraphElement | null)[]>([]);
  const lyricsScrollRef = React.useRef<HTMLDivElement | null>(null);
  const autoScrollPauseRef = React.useRef(0);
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
  // With the native iOS player the web sheet never opens, so lyrics load
  // for every track and are mirrored to Swift (see the effect below).
  const nativeLyrics = useDock((s) => s.native);
  React.useEffect(() => {
    if ((!sheetOpen && !nativeLyrics) || !track) return;
    // Bundled lyrics (local leak song): no network lookup needed.
    if (track.lyrics && track.lyrics.length > 0) {
      setLyricsData({ synced: true, lines: track.lyrics });
      setLyricsLoading(false);
      return;
    }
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
      const finish = (v: LyricsData) => {
        // Never cache an empty result: a transient failure (backend
        // asleep, slow network) must not stick for the whole session.
        if (v.lines.length > 0) lyricsCacheRef.current.set(key, v);
        if (!cancelled) setLyricsData(v);
      };
      // Race direct LRCLIB (works outside the LAN / backend off) against
      // our backend in parallel; first non-empty answer wins.
      const directP = fetchLyricsDirect(track.artist, track.title, track.durationSec).catch(
        () => null,
      );
      const backendP: Promise<LyricsData | null> = (async () => {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 9000);
          let res: Response;
          try {
            const params = new URLSearchParams({ artist: track.artist, title: track.title });
            if (track.durationSec) params.set("duration", String(track.durationSec));
            res = await fetch(`${apiOrigin()}/api/lyrics?${params.toString()}`, {
              signal: ctrl.signal,
            });
          } finally {
            clearTimeout(timer);
          }
          if (!res.ok) return null;
          const data = await res.json();
          const lines = Array.isArray(data?.lines) ? data.lines : [];
          return lines.length > 0 ? { synced: !!data?.synced, lines } : null;
        } catch {
          return null;
        }
      })();
      const winner = await new Promise<LyricsData | null>((resolve) => {
        let settled = false;
        let pending = 2;
        const hit = (v: LyricsData | null) => {
          if (settled) return;
          if (v && v.lines.length > 0) {
            settled = true;
            resolve(v);
          } else if (--pending <= 0) {
            settled = true;
            resolve(null);
          }
        };
        directP.then(hit, () => hit(null));
        backendP.then(hit, () => hit(null));
      });
      if (winner) finish(winner);
      else if (!cancelled) setLyricsData({ synced: false, lines: [] });
      if (!cancelled) setLyricsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [sheetOpen, nativeLyrics, track?.id]);

  // Reset sub-views whenever the player sheet closes.
  React.useEffect(() => {
    if (!sheetOpen) {
      setLyricsFull(false);
      setAboutExpanded(false);
      setPreviewCollapsed(false);
      setSectionsHidden(true);
    }
  }, [sheetOpen]);

  // "About the artist" lookup by the track's first artist name.
  React.useEffect(() => {
    if (!sheetOpen || !track) return;
    const artistName = track.artist.split(",")[0]?.trim();
    if (!artistName) return;
    if (aboutCacheRef.current.has(artistName)) {
      setAboutInfo(aboutCacheRef.current.get(artistName) ?? null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const found = await searchJioSaavnArtists(artistName, 5);
        const match =
          found.find((a) => a.name.toLowerCase() === artistName.toLowerCase()) ??
          found[0];
        if (!match) throw new Error("artist not found");
        const det = await getJioSaavnArtist(match.id);
        const info: AboutInfo | null = det
          ? {
              id: match.id,
              name: det.name,
              thumbnail: det.thumbnail || match.thumbnail,
              followers: det.followers,
              verified: det.verified,
              bio: det.bio,
            }
          : null;
        aboutCacheRef.current.set(artistName, info);
        if (!cancelled) setAboutInfo(info);
      } catch {
        aboutCacheRef.current.set(artistName, null);
        if (!cancelled) setAboutInfo(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetOpen, track?.id]);

  // Per-line timestamps for highlighting. Synced lyrics use their
  // real times; plain lyrics get estimated times spread over the
  // track by character count so the karaoke highlight still works.
  const lyricTimes = React.useMemo<number[]>(() => {
    if (!lyricsData || lyricsData.lines.length === 0) return [];
    if (lyricsData.synced) return lyricsData.lines.map((l) => l.timeMs ?? -1);
    const durMs = (track?.durationSec ?? 0) * 1000;
    if (!durMs) return lyricsData.lines.map(() => -1);
    const total = lyricsData.lines.reduce((a, l) => a + l.text.length + 1, 0) || 1;
    const intro = Math.min(12000, durMs * 0.05);
    let cum = 0;
    return lyricsData.lines.map((l) => {
      const t = intro + ((durMs - intro) * cum) / total;
      cum += l.text.length + 1;
      return t;
    });
  }, [lyricsData, track?.durationSec]);

  // Lyrics -> native iOS player (lines with their start times in ms; plain
  // lyrics carry the estimated times computed above, or -1).
  React.useEffect(() => {
    if (!nativeLyrics || !track) return;
    postDock({
      kind: "lyrics",
      id: track.id,
      loading: lyricsLoading,
      synced: !!lyricsData?.synced,
      lines: (lyricsData?.lines ?? []).map((l, i) => ({ t: lyricTimes[i] ?? -1, text: l.text })),
    });
  }, [nativeLyrics, track?.id, lyricsData, lyricsLoading, lyricTimes]);

  // Line timing follows the lyric timestamps exactly — no lead
  // offset (a lead made lines change before they finished singing).
  const lyricLiveMs = liveMs;
  const activeLyricIdx =
    lyricTimes.length > 0
      ? lyricTimes.reduce((acc, t, i) => (t >= 0 && lyricLiveMs >= t ? i : acc), -1)
      : -1;
  React.useEffect(() => {
    if (!sheetOpen || !lyricsFull || activeLyricIdx < 0) return;
    // Don't fight the user's own scrolling.
    if (Date.now() < autoScrollPauseRef.current) return;
    const container = lyricsScrollRef.current;
    const el = lyricRefs.current[activeLyricIdx];
    if (!container || !el) return;
    // Scroll the LYRICS container itself (the fixed overlay), never
    // the player sheet behind it. The sheet is also a scroller, and
    // scrollTo on the overlay used to bleed into it on iOS, making
    // the whole page judder back and forth behind the lyrics.
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const top =
      container.scrollTop + (eRect.top - cRect.top) - container.clientHeight / 2 + eRect.height / 2;
    try {
      container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } catch {
      container.scrollTop = Math.max(0, top);
    }
  }, [activeLyricIdx, sheetOpen, lyricsFull]);
  // While the full-screen lyrics are open, lock the player sheet
  // behind them so playhead-driven sheet scrolling can never move.
  React.useEffect(() => {
    if (!sheetOpen || !lyricsFull) return;
    const sheet = document.querySelector('[role="dialog"][aria-label="Now Playing"]') as HTMLElement | null;
    if (!sheet) return;
    const lockedTop = sheet.scrollTop;
    const lock = () => {
      if (sheet.scrollTop !== lockedTop) sheet.scrollTop = lockedTop;
    };
    sheet.addEventListener("scroll", lock, { passive: true });
    return () => sheet.removeEventListener("scroll", lock);
  }, [sheetOpen, lyricsFull]);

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
      !!a && dur > 0 && (a.ended || a.currentTime * 1000 >= dur - 250);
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
  // Known length from the catalogue wins when the element's value is
  // missing or clearly wrong (less than half of it).
  const knownDurMs = (track?.durationSec ?? 0) * 1000;
  const dur =
    liveDur > 0 && !(knownDurMs > 0 && liveDur < knownDurMs * 0.5)
      ? liveDur
      : knownDurMs || liveDur || 0;
  const progress = dur > 0 ? Math.min(100, (liveMs / dur) * 100) : 0;
  const hostCanControl = inJam ? isHost : true;

  // ---- Native media session (lock screen / control center / widget) ----
  // Latest handler closures for the once-registered native listeners.
  const mediaHandlersRef = React.useRef<{
    doPlay: () => void;
    doPause: () => void;
    doNext: () => void;
    doPrev: () => void;
    commitSeek: (ms: number) => void;
    actuallyPlaying: boolean;
    likeCurrent: () => void;
  } | null>(null);
  React.useEffect(() => {
    mediaHandlersRef.current = {
      doPlay,
      doPause,
      doNext,
      doPrev,
      commitSeek,
      actuallyPlaying,
      likeCurrent: () => {
        if (track) toggleLike(track);
      },
    };
  });
  React.useEffect(() => {
    const unsub = registerMediaHandlers({
      onAction: (action, pos) => {
        const h = mediaHandlersRef.current;
        if (!h) return;
        if (action === "play") h.doPlay();
        else if (action === "pause" || action === "stop") h.doPause();
        else if (action === "toggle") {
          if (h.actuallyPlaying) h.doPause();
          else h.doPlay();
        } else if (action === "next") h.doNext();
        else if (action === "prev") h.doPrev();
        else if (action === "seek") h.commitSeek(pos);
        else if (action === "like") h.likeCurrent();
      },
      onWidgetTrack: (t) => {
        personalPlayList([t]);
      },
    });
    return unsub;
  }, [personalPlayList]);

  // Mirror track + play state into the system media session (and
  // the widget's now-playing/history prefs).
  React.useEffect(() => {
    void syncMediaNowPlaying(track, actuallyPlaying, liveMs, dur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id, actuallyPlaying]);

  // Keep the lock-screen seekbar position fresh while playing.
  React.useEffect(() => {
    if (!actuallyPlaying || !track) return;
    const iv = setInterval(() => {
      const a = audioRef;
      void syncMediaNowPlaying(
        track,
        true,
        a ? a.currentTime * 1000 : liveMs,
        dur,
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, 5000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actuallyPlaying, track?.id, audioRef]);

  // Download state for the current track (offline button).
  const [dlDone, setDlDone] = React.useState(false);
  const [dlPct, setDlPct] = React.useState<number | null>(null);
  React.useEffect(() => {
    const sync = () => setDlDone(!!getDownload(track?.id ?? ""));
    sync();
    window.addEventListener("drifie:downloads", sync);
    return () => window.removeEventListener("drifie:downloads", sync);
  }, [track?.id]);

  // Keep the rAF-read ref in sync with the derived duration.
  React.useEffect(() => {
    durRef.current = dur;
  }, [dur]);

  // No track anywhere: show nothing (no empty placeholder bar).
  // The music bar only appears once a song is queued/playing.
  // 60fps dock minimise: footer snaps to its new spot via the
  // data-dock-min attribute; the glass layer FLIPs from the old rect
  // (transform only) and the content fades in.
  const hasTrack = !!track;
  React.useLayoutEffect(() => {
    const f = footerRef.current;
    if (f) f.dataset.dockMin = useDock.getState().min ? "1" : "0";
    return useDock.subscribe((st, prev) => {
      if (st.min === prev.min) return;
      const footer = footerRef.current;
      const bg = footerBgRef.current;
      if (!footer || !bg) return;
      const from = bg.getBoundingClientRect();
      // Song bar content (art, title, buttons) measured before the snap so
      // it can glide down into / up out of the tab-bar row like Apple Music.
      const kids = Array.from(footer.children).filter(
        (c) => c !== bg && !(c as HTMLElement).hasAttribute("data-flip-ghost"),
      ) as HTMLElement[];
      const before = kids.map((k) => k.getBoundingClientRect());
      footer.dataset.dockMin = st.min ? "1" : "0";
      // Only animate when the player actually moved (phones). On desktop
      // the layout does not change, and animating here made it blink.
      if (flipFrom(bg, from, 540, window.innerWidth < 640 ? 30 : 20)) {
        slideFrom(kids, before, 540);
      }
    });
  }, [hasTrack]);

  // Publish track presence so the tab bar knows whether the collapsed dock
  // merges into the Home circle + compact mini player + Search circle row.
  React.useLayoutEffect(() => {
    useDock.getState().setHasTrack(hasTrack);
  }, [hasTrack]);
  React.useEffect(
    () => () => {
      useDock.getState().setHasTrack(false);
    },
    [],
  );

  // Track change in the mini player: new art + title slide in from the
  // left with a fade, the old ones ghost out to the right.
  const prevMpTrackRef = React.useRef<{
    id: string;
    title: string;
    artist: string;
    thumbnail: string;
  } | null>(null);
  React.useLayoutEffect(() => {
    const cur = track
      ? { id: track.id, title: track.title, artist: track.artist, thumbnail: track.thumbnail }
      : null;
    const prev = prevMpTrackRef.current;
    prevMpTrackRef.current = cur;
    if (!cur || !prev || prev.id === cur.id || prefersReducedMotion()) return;
    const art = mpArtRef.current;
    if (art) {
      const r = art.getBoundingClientRect();
      if (r.width > 0) {
        const g = document.createElement("img");
        g.src = prev.thumbnail;
        g.alt = "";
        g.className = "mp-art";
        ghostOutRight(g, r);
        slideInFromLeft(art);
      }
    }
    const info = mpInfoRef.current;
    if (info) {
      const r = info.getBoundingClientRect();
      if (r.width > 0) {
        const g = document.createElement("div");
        g.className = "mp-info";
        const t = document.createElement("div");
        t.className = "mp-title";
        t.textContent = prev.title;
        const a = document.createElement("div");
        a.className = "mp-artist";
        a.textContent = prev.artist;
        g.appendChild(t);
        g.appendChild(a);
        ghostOutRight(g, r);
        slideInFromLeft(info, 20);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id]);

  // Blurred artwork gradient behind the full-screen player (mobile).
  const [sheetBg, setSheetBg] = React.useState<string | null>(null);
  const sheetFallback = fallbackGradient(`${track?.id ?? ""}:${track?.title ?? ""}`);
  React.useEffect(() => {
    if (!sheetOpen || !track?.thumbnail) return;
    let alive = true;
    setSheetBg(null);
    void extractArtworkGradient(track.thumbnail).then((g) => {
      if (alive && g) setSheetBg(g);
    });
    return () => {
      alive = false;
    };
  }, [sheetOpen, track?.thumbnail]);

  // ---- Native SwiftUI dock bridge (iOS) ----------------------------------
  // Mirror the player state into the native bottom bar and expose the
  // controls the native buttons call back into.
  const nativeDock = useDock((s) => s.native);
  const nativePlayerRef = React.useRef<{
    toggle: () => void;
    play: () => void;
    pause: () => void;
    next: () => void;
    prev: () => void;
    seek: (ms: number) => void;
    shuffle: () => void;
    repeat: () => void;
    like: () => void;
  }>({
    toggle: () => {},
    play: () => {},
    pause: () => {},
    next: () => {},
    prev: () => {},
    seek: () => {},
    shuffle: () => {},
    repeat: () => {},
    like: () => {},
  });
  nativePlayerRef.current = {
    toggle: () => (actuallyPaused ? doPlay() : doPause()),
    play: () => doPlay(),
    pause: () => doPause(),
    next: () => {
      if (!(inJam && !hostCanControl)) doNext();
    },
    prev: () => doPrev(),
    seek: (ms: number) => {
      if (hostCanControl && Number.isFinite(ms)) commitSeek(Math.max(0, ms));
    },
    shuffle: () => toggleShuffle(),
    repeat: () => cycleRepeat(),
    like: () => {
      if (track) toggleLike(track);
    },
  };
  React.useEffect(() => {
    if (!nativeDock) return;
    const api = {
      toggle: () => nativePlayerRef.current.toggle(),
      play: () => nativePlayerRef.current.play(),
      pause: () => nativePlayerRef.current.pause(),
      next: () => nativePlayerRef.current.next(),
      prev: () => nativePlayerRef.current.prev(),
      seek: (ms: number) => nativePlayerRef.current.seek(ms),
      shuffle: () => nativePlayerRef.current.shuffle(),
      repeat: () => nativePlayerRef.current.repeat(),
      like: () => nativePlayerRef.current.like(),
    };
    (window as unknown as { __drifieDockPlayer?: typeof api }).__drifieDockPlayer = api;
    return () => {
      const w = window as unknown as { __drifieDockPlayer?: typeof api };
      if (w.__drifieDockPlayer === api) delete w.__drifieDockPlayer;
    };
  }, [nativeDock]);
  const nativeLiked = track ? liked.some((t) => t.id === track.id) : false;
  React.useEffect(() => {
    if (!nativeDock) return;
    postDock({
      kind: "player",
      hasTrack: !!track,
      id: track?.id ?? "",
      title: track?.title ?? "",
      artist: track?.artist ?? "",
      artwork: track?.thumbnail ?? "",
      playing: actuallyPlaying,
      canNext: inJam ? hostCanControl : true,
      progressMs: Math.round(liveMs),
      durationMs: Math.round(dur),
      shuffle: shuffle && !inJam,
      repeat: repeatMode,
      liked: nativeLiked,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    nativeDock,
    track?.id,
    track?.title,
    track?.artist,
    track?.thumbnail,
    actuallyPlaying,
    inJam,
    hostCanControl,
    liveMs,
    dur,
    shuffle,
    repeatMode,
    nativeLiked,
  ]);

  if (!track) return null;

  return (
    <>
    {/* Phone mini player pill: floating glass capsule above the tab bar */}
    <div className="mini-player" data-playing={actuallyPlaying ? "1" : "0"}>
      <span className="mp-bg dock-glass" aria-hidden="true" />
      <div
        className="mp-in"
        role="button"
        tabIndex={0}
        aria-label="Open Now Playing"
        title="Open Now Playing"
        onClick={openSheet}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openSheet();
          }
        }}
      >
        <img
          ref={(el) => {
            miniArtMobileRef.current = el;
            mpArtRef.current = el;
          }}
          src={track.thumbnail}
          alt=""
          className="mp-art"
          style={{ visibility: artFlying ? "hidden" : undefined }}
        />
        <div ref={mpInfoRef} className="mp-info">
          <div className="mp-title" title={track.title}>{track.title}</div>
          <div className="mp-artist" title={track.artist}>{track.artist}</div>
        </div>
      </div>
      <button
        type="button"
        className="mp-play lg sp"
        aria-label={isPlaying ? "Pause" : "Play"}
        onClick={actuallyPaused ? doPlay : doPause}
        {...pressProps()}
      >
        <span className="pp-ico pp-play" data-on={actuallyPaused ? "1" : "0"} aria-hidden="true">
          <PlayIcon className="text-[20px] ml-0.5" />
        </span>
        <span className="pp-ico pp-pause" data-on={actuallyPaused ? "0" : "1"} aria-hidden="true">
          <PauseIcon className="text-[20px]" />
        </span>
      </button>
      <button
        type="button"
        className="mp-next sp"
        aria-label="Next"
        disabled={inJam ? !hostCanControl : false}
        onClick={doNext}
        {...pressProps()}
      >
        <span className="mp-next-ico">
          <SkipNextIcon className="text-[22px]" />
        </span>
      </button>
    </div>

    <footer ref={footerRef} className={`hidden md:flex relative isolate min-h-[56px] sm:h-[74px] mx-4 mb-2 md:mb-4 mt-1 rounded-[22px] sm:rounded-[18px] dock-footer pointer-events-auto px-2.5 sm:px-4 py-1.5 sm:py-0 items-center gap-2 sm:gap-4 shrink-0 z-20 min-w-0 text-ink-primary`}>
      <span ref={footerBgRef} aria-hidden="true" className="lg absolute inset-0 -z-10 rounded-[inherit] pointer-events-none" />
      {track ? (
        <>
          {/* Left: track info */}
          <div
            className="flex items-center gap-2.5 sm:gap-3 flex-1 md:flex-none md:w-[34%] lg:w-[28%] min-w-0 cursor-pointer"
            onClick={openSheet}
            title="Open Now Playing"
          >
            <img
              ref={miniArtRef}
              src={track.thumbnail}
              alt=""
              className="w-10 h-10 sm:w-12 sm:h-12 rounded-[8px] object-cover shrink-0 bg-fill"
              style={{ visibility: artFlying ? "hidden" : undefined }}
            />
            {actuallyPlaying && (
              <span className="hidden xl:inline-flex shrink-0" aria-hidden="true">
                <span className="eq text-accent">
                  <span />
                  <span />
                  <span />
                </span>
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div
                className="min-w-0 text-[14px] sm:text-[15px] leading-[19px] font-semibold tracking-[-0.1px] text-ink-primary truncate cursor-pointer"
                title={track.title}
              >
                {track.title}
              </div>
              <div
                className="min-w-0 text-[12px] sm:text-[13px] leading-[17px] text-ink-secondary truncate hover:text-ink-primary cursor-pointer"
                title={track.artist}
              >
                {track.artist}
              </div>
            </div>
            <button
              className={`hidden xl:inline-flex btn-icon !p-2 shrink-0 ${liked.some((t) => t.id === track.id) ? "!text-accent-text" : "text-ink-secondary hover:text-accent-text"}`}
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
          <div className="flex-1 min-w-0 hidden md:flex flex-col items-center gap-1 max-w-[44%] lg:max-w-[40%]">
            <div className="flex items-center gap-3.5 lg:gap-5 text-ink-secondary">
              <button
                className={`btn-icon !p-1.5 relative ${shuffle && !inJam ? "!text-accent-text" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                aria-label="Shuffle"
                aria-pressed={shuffle}
                title={inJam ? "Shuffle is for your personal queue" : "Shuffle"}
                disabled={inJam}
                onClick={toggleShuffle}
              >
                <ShuffleIcon className="text-base" />
                {shuffle && !inJam && <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />}
              </button>
              <button
                className="btn-icon !p-2 disabled:opacity-40"
                aria-label="Previous"
                disabled={inJam ? !hostCanControl : personalIdx <= 0}
                onClick={doPrev}
              >
                <SkipPrevIcon className="text-xl" />
              </button>
              <button
                className="btn-circle btn-circle-lg w-10 h-10 disabled:opacity-40"
                aria-label={isPlaying ? "Pause" : "Play"}
                onClick={actuallyPaused ? doPlay : doPause}
              >
                {actuallyPaused ? <PlayIcon className="text-lg ml-0.5" /> : <PauseIcon className="text-lg" />}
              </button>
              <button
                className="btn-icon !p-2 disabled:opacity-40"
                aria-label="Next"
                onClick={doNext}
              >
                <SkipNextIcon className="text-xl" />
              </button>
              <button
                className={`btn-icon !p-1.5 relative ${repeatMode !== "off" && !inJam ? "!text-accent-text" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                aria-label="Repeat"
                aria-pressed={repeatMode !== "off"}
                title={inJam ? "Repeat is for your personal queue" : `Repeat: ${repeatMode}`}
                disabled={inJam}
                onClick={cycleRepeat}
              >
                <RepeatIcon className="text-base" />
                {repeatMode === "one" && !inJam && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-accent text-white text-[8px] font-bold flex items-center justify-center">1</span>
                )}
                {repeatMode === "all" && !inJam && <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />}
              </button>
            </div>

            <div className="flex items-center gap-2 w-full">
              <span ref={desktopTimeRef} className="text-[11px] leading-[14px] tabular-nums text-ink-tertiary w-10 text-right">{fmt(liveMs)}</span>
              <input
                ref={desktopSeekRef}
                type="range"
                className="spotify flex-1"
                min={0}
                max={dur || 100}
                defaultValue={Math.min(liveMs, dur)}
                disabled={!hostCanControl}
                style={{
                  ["--track" as any]: `linear-gradient(to right, #0066FF ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%, rgba(120,120,128,0.3) ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%)`,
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
              <span ref={desktopDurRef} className="text-[11px] leading-[14px] tabular-nums text-ink-tertiary w-10">{fmt(dur)}</span>
            </div>
            {audioError && (
              <div className="text-[11px] leading-[14px] font-medium" style={{ color: "rgb(var(--red-text))" }}>{audioError}</div>
            )}
            {!audioError && playIntent && readyState >= 2 && !actuallyPlaying && (
              <button
                className="text-[11px] leading-[14px] font-semibold underline"
                style={{ color: "rgb(var(--accent-text))" }}
                onClick={() => audioRef?.play().catch(() => {})}
              >
                {inJam ? "Tap to sync audio" : "Tap to enable audio"}
              </button>
            )}
          </div>

          {/* Center: mobile compact (<md) */}
          <div className="flex md:hidden shrink-0 flex-col items-stretch justify-center gap-0.5">
            <div className="flex items-center gap-0.5">
              <button
                className="hidden"
                aria-label="Shuffle"
                aria-pressed={shuffle}
                disabled={inJam}
                onClick={toggleShuffle}
              >
                <ShuffleIcon className="text-sm" />
              </button>
              <button
                className="hidden"
                aria-label="Previous"
                disabled={inJam ? !hostCanControl : personalIdx <= 0}
                onClick={doPrev}
              >
                <SkipPrevIcon className="text-base" />
              </button>
              <button
                className="lg lg-btn w-10 h-10 rounded-full inline-flex items-center justify-center text-ink-primary disabled:opacity-40 shrink-0"
                aria-label={isPlaying ? "Pause" : "Play"}
                onClick={actuallyPaused ? doPlay : doPause}
              >
                {actuallyPaused ? <PlayIcon className="text-[22px] ml-0.5" /> : <PauseIcon className="text-[22px]" />}
              </button>
              <button
                className="btn-icon !p-2 text-ink-primary disabled:opacity-40 shrink-0"
                aria-label="Next"
                onClick={doNext}
              >
                <SkipNextIcon className="text-[22px]" />
              </button>
<div ref={mobileTimeRef} className="hidden">
                {fmt(liveMs)} / <span ref={mobileDurRef} className="tabular-nums">{fmt(dur)}</span>
              </div>
            </div>
            <input
              ref={mobileSeekRef}
              type="range"
              className="spotify w-full hidden"
              min={0}
              max={dur || 100}
              defaultValue={Math.min(liveMs, dur)}
              disabled={!hostCanControl}
              style={{
                ["--track" as any]: `linear-gradient(to right, #0066FF ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%, rgba(120,120,128,0.3) ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%)`,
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
{audioError && <div className="text-[11px] leading-[14px] font-medium text-center" style={{ color: "rgb(var(--red-text))" }}>{audioError}</div>}
              {!audioError && playIntent && readyState >= 2 && !actuallyPlaying && (
                <button
                  className="text-[11px] leading-[14px] font-semibold underline text-center"
                  style={{ color: "rgb(var(--accent-text))" }}
                  onClick={() => audioRef?.play().catch(() => {})}
                >
                  {inJam ? "Tap to sync audio" : "Tap to enable audio"}
                </button>
              )}
          </div>

          {/* Right: queue + volume */}
          <div className={`flex items-center justify-end gap-1 sm:gap-2 lg:w-[28%] shrink-0 dock-hide-min`}>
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
                <div className="lg absolute right-0 bottom-12 w-72 sm:w-80 max-h-96 overflow-y-auto rounded-[20px] p-2 no-scrollbar">
                  <div className="px-2.5 py-1.5 text-[13px] leading-[18px] text-ink-secondary font-semibold">
                    {inJam ? "Jam queue" : "Playing next"}
                  </div>
                  <ol className="space-y-0.5 text-sm">
                    {(inJam ? (room?.queue ?? []) : personalQueue).map((t, i) => {
                      const isCurrent = inJam
                        ? t.id === room?.currentTrackId
                        : i === personalIdx;
                      return (
                        <li
                          key={`${t.id}-${i}`}
                          className={`flex items-center gap-2.5 rounded-[12px] px-2 py-1.5 press ${
                            isCurrent ? "bg-[rgba(0,102,255,0.10)]" : ""
                          }`}
                        >
                          <span className="thumb-36"><img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" /></span>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`min-w-0 truncate text-[14px] leading-[19px] font-semibold tracking-[-0.1px] ${isCurrent ? "text-accent-strong" : "text-ink-primary"}`}
                              title={t.title}
                            >
                              {t.title}
                            </div>
                            <div
                              className="min-w-0 truncate text-[12px] leading-[16px] text-ink-secondary"
                              title={t.artist}
                            >
                              {t.artist}
                            </div>
                          </div>
                          {isCurrent && <span className="text-accent-text text-xs shrink-0">▶</span>}
                          {!inJam && !isCurrent && (
                            <button
                              className="btn-icon !p-1 text-ink-tertiary hover:text-ink-primary text-xs shrink-0"
                              onClick={() => personalRemove(i)}
                              title="Remove"
                            >
                              ✕
                            </button>
                          )}
                          {inJam && isHost && !isCurrent && (
                            <button
                              className="btn-icon !p-1 text-ink-tertiary hover:text-[color:rgb(var(--red-text))] text-xs shrink-0"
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
                      className="mt-2 w-full text-[13px] leading-[18px] font-medium text-ink-secondary hover:text-ink-primary py-1.5"
                      onClick={() => personalClear()}
                    >
                      Clear queue
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              className="hidden sm:inline-flex btn-icon !p-2 text-ink-secondary hover:text-ink-primary"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? <MuteIcon className="text-base" /> : <VolumeIcon className="text-base" />}
            </button>
            <input
              type="range"
              className="hidden lg:inline-block spotify w-24"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : vol}
              onChange={(e) => setVol(Number(e.target.value))}
              style={{
                ["--track" as any]: `linear-gradient(to right, #0066FF ${(muted ? 0 : vol) * 100}%, rgba(120,120,128,0.3) ${(muted ? 0 : vol) * 100}%)`,
              } as React.CSSProperties}
              aria-label="Volume"
            />
          </div>
        </>
      ) : (
        <div className="text-ink-secondary text-[13px] sm:text-[14px]">Pick a song to start playing.</div>
      )}

      {/* Expanded Now Playing sheet (Apple Music style full player) */}
      {sheetOpen &&
        track &&
        createPortal(
        <div
          className="fixed inset-0 z-50 overflow-hidden"
          role="dialog"
          aria-label="Now Playing"
        >
          <div
            ref={sheetBackdropRef}
            className={`absolute inset-0 sheet-backdrop ${sheetClosing ? "anim-fade-out" : "anim-fade-in"}`}
            style={{ backgroundColor: "var(--scrim)" }}
            onClick={() => closeSheet()}
          />
          {/* Phone: full-screen blurred gradient sampled from the artwork */}
          <div
            className={`sheet-bg sm:hidden ${sheetClosing ? "anim-fade-out" : "anim-fade-in"}`}
            aria-hidden="true"
          >
            <div
              className="sheet-bg-blur"
              style={{ backgroundImage: sheetBg ?? sheetFallback }}
            />
            <div className="sheet-bg-tint" />
          </div>
          <div
            ref={sheetPanelRef}
            className="sheet-panel relative h-full flex justify-center sm:min-h-full sm:h-auto sm:px-6 sm:pt-[calc(env(safe-area-inset-top)+24px)] sm:pb-[calc(env(safe-area-inset-bottom)+24px)] sm:overflow-y-auto sm:no-scrollbar"
          >
            <div
              ref={sheetScrollRef}
              onScroll={(e) => {
                // Sliding up the player page collapses the lyrics
                // preview to a single line.
                if (e.currentTarget.scrollTop > 140) setPreviewCollapsed(true);
              }}
              className={`relative w-full h-full sm:h-auto sm:max-w-[600px] sm:my-auto overflow-y-auto overflow-x-hidden no-scrollbar sm:rounded-[28px] sm:bg-surface sm:p-7 sm:shadow-[0_24px_60px_rgba(0,0,0,0.28)] text-ink-primary px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-[calc(env(safe-area-inset-bottom)+12px)] ${
                sheetClosing ? "anim-fade-out" : "anim-fade-in"
              }`}
            >
              
              <div className="relative mx-auto w-full max-w-[560px]">
              <div
                className="sheet-drag-zone"
                onPointerDown={sheetDown}
                onPointerMove={sheetMove}
                onPointerUp={sheetUp}
                onPointerCancel={sheetUp}
                onDragStart={(e) => e.preventDefault()}
              >
              <div className="relative flex items-center justify-between mb-5">
                <button
                  className="lg lg-btn w-10 h-10 rounded-full flex items-center justify-center text-ink-primary shrink-0"
                  onClick={() => closeSheet()}
                  aria-label="Close player"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                <div className="absolute left-1/2 -translate-x-1/2 text-center max-w-[55%] pointer-events-none">
                  <div className="text-[11px] leading-[14px] font-medium text-ink-secondary truncate">Playing from drifie</div>
                  <div className="text-[14px] leading-[19px] font-semibold text-ink-primary truncate">{track.title}</div>
                </div>
                <button
                  className="lg lg-btn h-9 px-4 rounded-full text-[14px] font-semibold text-ink-primary shrink-0"
                  onClick={() => closeSheet()}
                >
                  Done
                </button>
              </div>

              <div
                className="relative mx-auto w-full max-w-[340px] cursor-grab active:cursor-grabbing"
                style={{ touchAction: "pan-y" }}
                ref={bigArtRef}
                onPointerDown={artDown}
                onPointerMove={artMove}
                onPointerUp={artEnd}
                onPointerCancel={artCancel}
              >
                {artView === 0 && (
                  <img
                    key={track.id}
                    src={track.thumbnail}
                    alt=""
                    draggable={false}
                    className={`w-full aspect-square object-cover rounded-[16px] shadow-[0_16px_36px_rgba(40,36,30,0.22)] dark:shadow-[0_16px_36px_rgba(0,0,0,0.5)] ${coverSlide}`}
                    style={{ visibility: artFlying ? "hidden" : undefined }}
                  />
                )}
                {artView === 1 && (
                  <div
                    className={`relative aspect-square w-full rounded-full shadow-none ring-1 ring-black/50 ${discSlide}`}
                  >
                    <div
                      className="absolute inset-0 rounded-full overflow-hidden anim-spin-slow"
                      style={{
                        // Glossy like the reference video: a very soft
                        // wide light sweep rotates with the disc. Wide,
                        // low-alpha stops only — no hard wedge edge, so
                        // nothing blinks once per revolution.
                        backgroundImage:
                          "conic-gradient(from 200deg, transparent 0deg, rgba(255,255,255,0.13) 70deg, transparent 150deg, transparent 180deg, rgba(255,255,255,0.045) 250deg, transparent 330deg), repeating-radial-gradient(circle at center, #030304 0px, #030304 4px, #0c0c11 5px, #010101 7px)",
                        animationPlayState: actuallyPlaying ? "running" : "paused",
                      }}
                    >
                      <div className="absolute inset-[16%] rounded-full border border-white/10" />
                      <div className="absolute inset-[24%] rounded-full border border-white/10" />
                      {/* no ring on the rotating layer: its rasterised
                          edge is what showed as a blinking white line */}
                      <img
                        src={track.thumbnail}
                        alt=""
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[38%] aspect-square object-cover rounded-full ring-4 ring-black/40"
                      />
                      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-black ring-2 ring-white/60" />
                    </div>
                    <div
                      className="absolute inset-0 rounded-full pointer-events-none"
                      style={{
                        background:
                          "radial-gradient(circle at 30% 20%, rgba(255,255,255,0.12), transparent 45%)",
                      }}
                    />
                  </div>
                )}
                {artView === 2 && (
                  <div className={`relative aspect-square w-full ${discSlide}`}>
                    <div className="absolute inset-0 rounded-full shadow-none ring-1 ring-black/50">
                      <div
                        className="absolute inset-0 rounded-full overflow-hidden anim-spin-slow"
                        style={{
                          backgroundImage:
                            "conic-gradient(from 200deg, transparent 0deg, rgba(255,255,255,0.13) 70deg, transparent 150deg, transparent 180deg, rgba(255,255,255,0.045) 250deg, transparent 330deg), repeating-radial-gradient(circle at center, #030304 0px, #030304 4px, #0c0c11 5px, #010101 7px)",
                          animationPlayState: actuallyPlaying ? "running" : "paused",
                        }}
                      >
                        <div className="absolute inset-[16%] rounded-full border border-white/10" />
                        <div className="absolute inset-[24%] rounded-full border border-white/10" />
                        <img
                          src={track.thumbnail}
                          alt=""
                          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[38%] aspect-square object-cover rounded-full ring-4 ring-black/40"
                        />
                        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-black ring-2 ring-white/60" />
                      </div>
                      <div
                        className="absolute inset-0 rounded-full pointer-events-none"
                        style={{
                          background:
                            "radial-gradient(circle at 30% 20%, rgba(255,255,255,0.12), transparent 45%)",
                        }}
                      />
                    </div>
                    {/* Tonearm clamp (SVG): needle sits mid-grooves while
                        playing; the arm swings up clear of the disc
                        when stopped. */}
                    <div
                      className="absolute inset-0 pointer-events-none transition-transform duration-700 ease-in-out"
                      style={{
                        transformOrigin: "86% 10%",
                        transform: actuallyPlaying ? "rotate(0deg)" : "rotate(68deg)",
                      }}
                    >
                      <div className="absolute inset-0 anim-arm-in" style={{ transformOrigin: "86% 10%" }}>
                      <svg
                        viewBox="0 0 100 100"
                        className="absolute inset-0 h-full w-full"
                        style={{ filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.55))" }}
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="tonearmMetal" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#fafafa" />
                            <stop offset="45%" stopColor="#d4d4d8" />
                            <stop offset="100%" stopColor="#71717a" />
                          </linearGradient>
                        </defs>
                        <line x1="86" y1="10" x2="65" y2="29" stroke="url(#tonearmMetal)" strokeWidth="2.6" strokeLinecap="round" />
                        <line x1="86" y1="9" x2="65" y2="28" stroke="rgba(255,255,255,0.65)" strokeWidth="0.7" strokeLinecap="round" />
                        <g transform="translate(65 29) rotate(-42)">
                          <rect x="-6" y="-3.5" width="12" height="7" rx="2" fill="#17181c" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
                          <line x1="0" y1="3.5" x2="0" y2="6.5" stroke="#0066FF" strokeWidth="1.4" strokeLinecap="round" />
                          <line x1="5" y1="-1" x2="8.5" y2="-3" stroke="#d4d4d8" strokeWidth="1.1" strokeLinecap="round" />
                        </g>
                        <circle cx="86" cy="10" r="6" fill="url(#tonearmMetal)" stroke="rgba(0,0,0,0.45)" strokeWidth="0.7" />
                        <circle cx="86" cy="10" r="2.4" fill="#27272a" />
                        <circle cx="84.8" cy="8.8" r="1" fill="rgba(255,255,255,0.8)" />
                      </svg>
                      </div>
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
                    aria-label={i === 0 ? "Show artwork" : i === 1 ? "Show disc" : "Show disc with clamp"}
                    onClick={() => setArtView(i)}
                    className={`rounded-full transition-all ${
                      artView === i ? "w-5 h-2 bg-accent" : "w-2 h-2 bg-ink-tertiary/50"
                    }`}
                  />
                ))}
              </div>
              </div>

              <div className="flex items-start justify-between gap-3 mt-5 max-w-[340px] mx-auto w-full">
                <div className="min-w-0">
                  <div className="text-[20px] leading-[25px] font-bold tracking-[-0.3px] text-ink-primary truncate" title={track.title}>
                    {track.title}
                  </div>
                  {/* Artist + quality badge on ONE line (a separate badge line
                      made the whole player card taller). */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`text-[14px] leading-[19px] text-ink-secondary truncate min-w-0 ${aboutInfo?.id ? "cursor-pointer hover:underline" : ""}`}
                      title={track.artist}
                      onClick={() => {
                        if (aboutInfo?.id) nav(`/artist/${aboutInfo.id}`);
                      }}
                    >
                      {track.artist}
                    </div>
                    {(() => {
                      // Apple Music-style badge: what is actually playing.
                      const qi = qualityOf(track);
                      if (!qi) return null;
                      return (
                        <span
                          className={`shrink-0 inline-flex items-center gap-1 h-[18px] px-1.5 rounded-[4px] text-[10px] font-semibold tracking-[0.01em] ${
                            qi.lossless
                              ? "bg-[rgba(0,102,255,0.12)] text-accent-text"
                              : "bg-fill text-ink-secondary"
                          }`}
                          title={qi.lossless ? "Lossless audio - bit-perfect, no compression loss" : "Compressed (lossy) audio"}
                        >
                          {qi.lossless && (
                            <svg viewBox="0 0 16 10" className="w-3 h-2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                              <path d="M1 5h2M4 2v6M7 1v8M10 3v4M13 2v6M15 5h0" />
                            </svg>
                          )}
                          {qi.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <button
                  className={`btn-icon !p-2 shrink-0 ${liked.some((t) => t.id === track.id) ? "!text-accent-text" : "text-ink-secondary hover:text-accent-text"}`}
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
                <WaveSeek
                  valueMs={Math.min(seekPreview ?? liveMs, dur || 0)}
                  durMs={dur || 100}
                  disabled={!hostCanControl}
                  playing={actuallyPlaying && seekPreview == null}
                  getValueMs={() => {
                    const a = audioRef;
                    return a ? a.currentTime * 1000 : liveMs;
                  }}
                  onScrub={(ms) => {
                    if (ms == null) {
                      setSeekPreview(null);
                      setSeeking(false);
                    } else if (hostCanControl) {
                      setSeeking(true);
                      setSeekPreview(ms);
                    }
                  }}
                  onCommit={(ms) => {
                    if (!hostCanControl) return;
                    commitSeek(ms);
                    setSeekPreview(null);
                    setSeeking(false);
                  }}
                />
                <div className="flex justify-between text-[12px] leading-[16px] text-ink-tertiary tabular-nums mt-1">
                  <span ref={sheetTimeRef}>{fmt(liveMs)}</span>
                  <span ref={sheetDurRef}>{fmt(dur)}</span>
                </div>
                {audioError && <div className="text-[12px] leading-[16px] font-medium text-center mt-1" style={{ color: "rgb(var(--red-text))" }}>{audioError}</div>}
              </div>

              <div
                className="flex items-center justify-center gap-5 sm:gap-7 mt-4 text-ink-secondary"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  className={`btn-icon !p-2 relative ${shuffle && !inJam ? "!text-accent-text" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                  aria-label="Shuffle"
                  aria-pressed={shuffle}
                  title={inJam ? "Shuffle is for your personal queue" : "Shuffle"}
                  disabled={inJam}
                  onClick={toggleShuffle}
                >
                  <ShuffleIcon className="text-lg" />
                  {shuffle && !inJam && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
                  )}
                </button>
                <button
                  className="btn-icon !p-2.5 disabled:opacity-40"
                  aria-label="Previous"
                  disabled={inJam ? !hostCanControl : personalIdx <= 0}
                  onClick={doPrev}
                >
                  <SkipPrevIcon className="text-2xl" />
                </button>
                <button
                  className="btn-circle btn-circle-lg w-14 h-14 disabled:opacity-40"
                  aria-label={isPlaying ? "Pause" : "Play"}
                  onClick={actuallyPaused ? doPlay : doPause}
                >
                  {actuallyPaused ? <PlayIcon className="text-2xl ml-0.5" /> : <PauseIcon className="text-2xl" />}
                </button>
                <button
                  className="btn-icon !p-2.5 disabled:opacity-40"
                  aria-label="Next"
                  disabled={inJam ? !hostCanControl : false}
                  onClick={doNext}
                >
                  <SkipNextIcon className="text-2xl" />
                </button>
                <button
                  className={`btn-icon !p-2 relative ${repeatMode !== "off" && !inJam ? "!text-accent-text" : "text-ink-secondary hover:text-ink-primary"} disabled:opacity-40`}
                  aria-label="Repeat"
                  aria-pressed={repeatMode !== "off"}
                  title={inJam ? "Repeat is for your personal queue" : `Repeat: ${repeatMode}`}
                  disabled={inJam}
                  onClick={cycleRepeat}
                >
                  <RepeatIcon className="text-lg" />
                  {repeatMode === "one" && !inJam && (
                    <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-accent text-white text-[8px] font-bold flex items-center justify-center">1</span>
                  )}
                  {repeatMode === "all" && !inJam && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
                  )}
                </button>
              </div>

              <div
                className="max-w-[420px] mx-auto w-full mt-3 flex items-center justify-between"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  className="btn-icon !p-2 text-ink-secondary hover:text-ink-primary active:opacity-60 transition"
                  aria-label={dlPct != null ? `Downloading ${dlPct}%` : dlDone ? "Downloaded — available offline" : "Download song for offline"}
                  title={dlDone ? "Downloaded" : "Download"}
                  disabled={dlPct != null}
                  onClick={async () => {
                    if (!track || dlPct != null || dlDone) return;
                    setDlPct(0);
                    try {
                      await downloadTrack(track, (pct) => setDlPct(pct));
                      setDlDone(true);
                    } catch {
                      /* failed — stay undownloaded */
                    } finally {
                      setDlPct(null);
                    }
                  }}
                >
                  {dlPct != null ? (
                    <span className="text-[10px] font-bold tabular-nums" style={{ color: "rgb(var(--accent-text))" }}>{dlPct}%</span>
                  ) : dlDone ? (
                    <CheckIcon className="text-accent-text text-xl" />
                  ) : (
                    <DownloadIcon className="text-xl" />
                  )}
                </button>
                {/* Lyrics: centred in the bottom row, between download and
                    queue (Apple Music bottom-bar position). */}
                <button
                  className="lg lg-btn h-9 px-4 rounded-full text-ink-primary text-[14px] font-semibold flex items-center gap-1.5"
                  onClick={() => setLyricsFull(true)}
                  aria-label="Open lyrics"
                >
                  <span aria-hidden="true" className="text-accent-text">♪</span> Lyrics
                </button>
                <button
                  className="btn-icon !p-2 text-ink-secondary hover:text-ink-primary active:opacity-60 transition"
                  aria-label="Open queue"
                  onClick={() => {
                    closeSheet();
                    setQueueOpen(true);
                  }}
                >
                  <QueueIcon className="text-xl" />
                </button>
              </div>

              {!sectionsHidden && (
              <div
                className="max-w-[420px] mx-auto w-full mt-4 rounded-[18px] bg-fill p-4 sm:p-5"
                style={{ touchAction: "none" }}
                onPointerDown={(e) => {
                  sectionDragRef.current = { y: e.clientY, toggled: false };
                }}
                onPointerMove={(e) => {
                  const s = sectionDragRef.current;
                  if (!s || s.toggled) return;
                  if (e.clientY - s.y > 60) {
                    s.toggled = true;
                    setSectionsHidden(true);
                  }
                }}
                onPointerUp={() => {
                  sectionDragRef.current = null;
                }}
                onPointerCancel={() => {
                  sectionDragRef.current = null;
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[15px] leading-[20px] font-semibold text-ink-primary">Lyrics preview</span>
                  <button
                    aria-label={previewCollapsed ? "Expand lyrics preview" : "Collapse lyrics preview"}
                    aria-expanded={!previewCollapsed}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-ink-secondary active:opacity-60 transition press"
                    onClick={() => setPreviewCollapsed((v) => !v)}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`transition-transform duration-300 ${previewCollapsed ? "rotate-180" : ""}`}
                    >
                      <path d="M6 15l6-6 6 6" />
                    </svg>
                  </button>
                </div>
                {previewCollapsed ? (
                  <button
                    type="button"
                    className="block w-full text-left mt-2 cursor-pointer"
                    onClick={() => setLyricsFull(true)}
                  >
                    <p className="text-[16px] leading-[22px] font-semibold text-ink-primary truncate">
                      {lyricsLoading
                        ? "Finding lyrics…"
                        : !lyricsData || lyricsData.lines.length === 0
                          ? "Lyrics not available for this song."
                          : (lyricsData.lines[Math.max(0, activeLyricIdx)]?.text ?? "")}
                    </p>
                  </button>
                ) : (
                  <>
                <button
                  type="button"
                  className="block w-full text-left mt-3 cursor-pointer"
                  onClick={() => setLyricsFull(true)}
                >
                  {lyricsLoading ? (
                    <p className="text-ink-secondary text-[15px]">Finding lyrics…</p>
                  ) : !lyricsData || lyricsData.lines.length === 0 ? (
                    <p className="text-ink-secondary text-[15px]">
                      Lyrics not available for this song.
                    </p>
                  ) : (
                    lyricsData.lines
                      .slice(Math.max(0, activeLyricIdx), Math.max(0, activeLyricIdx) + 3)
                      .map((l, i) => (
                        <p
                          key={`${Math.max(0, activeLyricIdx) + i}-${l.text}`}
                          className={
                            i === 0
                              ? "text-[19px] leading-[25px] font-bold text-ink-primary"
                              : "text-[15px] leading-[21px] font-semibold text-ink-secondary mt-1.5"
                          }
                        >
                          {l.text}
                        </p>
                      ))
                  )}
                </button>
                <button
                  onClick={() => setLyricsFull(true)}
                  className="mt-4 rounded-full bg-surface text-ink-primary text-[13px] leading-[18px] font-semibold px-4 h-9 transition-opacity active:opacity-60 press"
                >
                  Show lyrics
                </button>
                  </>
                )}
              </div>
              )}

              <div className="h-8" />
              </div>


              {lyricsFull && (
                <div
                  ref={lyricsScrollRef}
                  className="fixed inset-0 z-20 bg-canvas/85 backdrop-blur-xl overflow-y-auto no-scrollbar anim-fade-in"
                  onTouchStart={() => {
                    autoScrollPauseRef.current = Date.now() + 2500;
                  }}
                  onWheel={() => {
                    autoScrollPauseRef.current = Date.now() + 2500;
                  }}
                >
                  <div className="min-h-full flex flex-col max-w-[640px] mx-auto w-full">
                    <div className="sticky top-[calc(env(safe-area-inset-top)+12px)] z-10 px-4">
                      <div className="flex items-center justify-between rounded-full lg px-2 py-2">
                      <button
                        className="lg lg-btn w-10 h-10 rounded-full flex items-center justify-center text-ink-primary shrink-0"
                        onClick={() => setLyricsFull(false)}
                        aria-label="Back to player"
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </button>
                      <div className="text-center max-w-[55%] pointer-events-none">
                        <div className="text-[14px] leading-[19px] font-semibold text-ink-primary truncate">{track.title}</div>
                        <div className="text-[11px] leading-[14px] text-ink-secondary truncate">{track.artist}</div>
                      </div>
                      <button
                        className={`btn-icon !p-2 shrink-0 ${liked.some((t) => t.id === track.id) ? "!text-accent-text" : "text-ink-secondary hover:text-accent-text"}`}
                        aria-label={liked.some((t) => t.id === track.id) ? "Remove from Liked Songs" : "Save to Liked Songs"}
                        onClick={() => toggleLike(track)}
                      >
                        <HeartIcon className="text-xl" />
                      </button>
                      </div>
                    </div>

                    <div className="flex-1 px-5 sm:px-8 py-6 space-y-5 pb-32">
                      {lyricsLoading ? (
                        <p className="text-ink-secondary text-[17px]">Finding lyrics…</p>
                      ) : !lyricsData || lyricsData.lines.length === 0 ? (
                        <p className="text-ink-secondary text-[17px]">
                          Lyrics not available for this song.
                        </p>
                      ) : (
                        <>
                          {lyricsData.lines.map((line, idx) => {
                            const words = line.text.split(/\s+/).filter(Boolean);
                            const lineStart = lyricTimes[idx] ?? 0;
                            const hasTiming = (lyricTimes[idx] ?? -1) >= 0;
                            const nextTime =
                              lyricTimes[idx + 1] >= 0
                                ? lyricTimes[idx + 1]
                                : track.durationSec
                                  ? track.durationSec * 1000
                                  : lineStart + 5000;
                            const spanMs = Math.max(0, nextTime - lineStart);
                            const effSpanMs = Math.min(
                              spanMs,
                              Math.max(1200, words.length * 420),
                            );
                            const totalChars =
                              words.reduce((a, w) => a + w.length + 1, 0) || 1;
                            let acc = 0;
                            const starts = words.map((w) => {
                              const s = lineStart + (effSpanMs * acc) / totalChars;
                              acc += w.length + 1;
                              return s;
                            });
                            const isActiveLine = idx === activeLyricIdx;
                            return (
                              <p
                                key={idx}
                                ref={(el) => {
                                  lyricRefs.current[idx] = el;
                                }}
                                className={`leading-[1.3] font-extrabold text-[24px] [content-visibility:auto] [transition-property:color,opacity,transform,filter] duration-500 ease-out ${
                                  isActiveLine ? "scale-[1.06] origin-left lyric-active-glow" : ""
                                } ${hostCanControl ? "cursor-pointer" : ""}`}
                                onClick={() => {
                                  if (!hostCanControl || !hasTiming) return;
                                  commitSeek(lineStart);
                                  if (actuallyPaused) doPlay();
                                }}
                              >
                                {words.map((w, wi) => {
                                  const rawWordEnd =
                                    wi === words.length - 1 ? nextTime : starts[wi + 1];
                                  return (
                                    <span
                                      key={wi}
                                      className={`transition-colors duration-500 ${
                                        isActiveLine
                                          ? "text-ink-primary"
                                          : activeLyricIdx >= 0 && idx < activeLyricIdx
                                            ? "text-ink-primary/55"
                                            : "text-ink-tertiary"
                                      }`}
                                    >
                                      {w}
                                      {wi < words.length - 1 ? " " : ""}
                                    </span>
                                  );
                                })}
                              </p>
                            );
                          })}
                          <p className="text-xs text-ink-tertiary pt-4">
                            {track.lyrics
                              ? "Lyrics from the song lyric video"
                              : "Lyrics provided by LRCLIB"}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+12px)] z-10 px-4 pb-1">
                      <div className="lg rounded-full px-3 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 text-ink-primary">
                        <button
                          className="btn-circle btn-circle-lg w-11 h-11 shrink-0 disabled:opacity-40"
                          aria-label={actuallyPaused ? "Play" : "Pause"}
                          onClick={actuallyPaused ? doPlay : doPause}
                        >
                          {actuallyPaused ? (
                            <PlayIcon className="text-xl ml-0.5" />
                          ) : (
                            <PauseIcon className="text-xl" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div
                            className="h-1.5 rounded-full bg-fill cursor-pointer"
                            onClick={(e) => {
                              if (!hostCanControl) return;
                              const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                              const f = Math.max(
                                0,
                                Math.min(1, (e.clientX - r.left) / r.width),
                              );
                              commitSeek(f * dur);
                            }}
                            aria-label="Seek"
                            role="slider"
                            aria-valuemin={0}
                            aria-valuemax={Math.round(dur)}
                            aria-valuenow={Math.round(Math.min(liveMs, dur))}
                          >
                            <div
                              className="h-full rounded-full bg-accent"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[11px] leading-[14px] text-ink-secondary tabular-nums mt-1">
                            <span>{fmt(Math.min(liveMs, dur))}</span>
                            <span>{fmt(dur)}</span>
                          </div>
                        </div>
                        <button
                          className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-ink-secondary hover:text-ink-primary active:opacity-60 transition"
                          aria-label="Share song"
                          onClick={async () => {
                            const payload = {
                              title: track.title,
                              text: `${track.title} — ${track.artist}`,
                              url: window.location.href,
                            };
                            const cancelled = (e: any) =>
                              String(e?.message ?? e).toLowerCase().includes("cancel");
                            try {
                              await Share.share(payload);
                              return;
                            } catch (e: any) {
                              if (cancelled(e)) return;
                            }
                            try {
                              await navigator.share(payload);
                              return;
                            } catch (e: any) {
                              if (cancelled(e)) return;
                            }
                            try {
                              await navigator.clipboard.writeText(
                                `${track.title} — ${track.artist}`,
                              );
                            } catch {
                              /* ignore */
                            }
                          }}
                        >
                          <svg
                            width="19"
                            height="19"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          >
                            <circle cx="18" cy="5" r="3" />
                            <circle cx="6" cy="12" r="3" />
                            <circle cx="18" cy="19" r="3" />
                            <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>,
        document.body,
      )}
    </footer>
    </>
  );
}
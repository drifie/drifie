// Song row used by every song list (Top Songs, search, Library, albums,
// playlists, artist pages). Row design unchanged; behaviour:
//
//  - Swipe RIGHT = Favourite / Unfavourite (soft red, heart).
//  - Swipe LEFT  = Add to Queue (muted theme colour), or a custom action
//    (playlists use it for "Remove").
//
// Performance (120 Hz feel): while the finger moves NOTHING goes through
// React. The row is its own compositing layer and only its transform is
// written (coalesced to one write per frame with requestAnimationFrame).
// The action backgrounds sit underneath at a fixed size and are revealed by
// the row sliding over them, so no width/layout changes per frame; the icon
// scale is a CSS variable on the row. Release uses a spring-like curve whose
// length follows the finger's velocity.
//
//  - Partial swipe (> 44 px) snaps open showing the action; tapping it runs it.
//  - Full swipe (> 45% of the width) runs it once (+ haptic) and springs back.
//  - Vertical movement first = page scroll (touch-action: pan-y; the browser
//    cancels our gesture), so scrolling never swipes and never stutters.
//  - Long press (450 ms, no movement) = context menu. Never text selectable.
import React from "react";
import type { Track } from "../lib/types";
import { useJamStore } from "../lib/store";
import { hapticLight } from "../lib/motion";
import { downloadTrack, downloadedTrack, getDownload } from "../lib/downloads";
import { DownloadIcon, CheckIcon, HeartIcon, QueueIcon } from "./icons";
import { NowPlayingBars, toast, useCurrentTrackId, useSongMenu } from "./SongActions";

export interface RowAction {
  label: string;
  color: string;
  icon: React.ReactNode;
  run: (t: Track) => void;
}

const OPEN_W = 84;
const OPEN_EVENT = "drifie:row-open";
const SPRING = "cubic-bezier(0.22, 1, 0.36, 1)";

export function SongRow({
  t,
  index = 0,
  onPlay,
  onAdd,
  leftAction,
  showMenuButton = false,
}: {
  t: Track;
  index?: number;
  onPlay: (t: Track) => void;
  /** Add to queue (default left swipe). */
  onAdd?: (t: Track) => void;
  /** Replaces the left-swipe action (e.g. Remove from playlist). */
  leftAction?: RowAction;
  /** Shows a "..." button that opens the context menu. */
  showMenuButton?: boolean;
}) {
  const toggleLike = useJamStore((s) => s.toggleLike);
  const liked = useJamStore((s) => s.liked.some((x) => x.id === t.id));
  const playing = useJamStore((s) => (s.room ? s.room.isPlaying : s.personalPlaying));
  const isCurrent = useCurrentTrackId() === t.id;
  const openMenu = useSongMenu((s) => s.open);

  const [dlPct, setDlPct] = React.useState<number | null>(null);
  const [isDl, setIsDl] = React.useState<boolean>(() => !!getDownload(t.id));

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const rowRef = React.useRef<HTMLElement | null>(null);
  const offset = React.useRef(0);
  const raf = React.useRef(0);
  const anim = React.useRef<Animation | null>(null);
  const g = React.useRef<{
    x: number;
    y: number;
    base: number;
    id: number;
    axis: "x" | "y" | null;
    moved: boolean;
    lastX: number;
    lastT: number;
    v: number;
  } | null>(null);
  const longTimer = React.useRef<number | null>(null);
  const suppressClick = React.useRef(false);
  const likedRef = React.useRef(liked);
  likedRef.current = liked;

  React.useEffect(() => {
    const sync = () => setIsDl(!!getDownload(t.id));
    sync();
    window.addEventListener("drifie:downloads", sync);
    return () => window.removeEventListener("drifie:downloads", sync);
  }, [t.id]);

  const left: RowAction = leftAction ?? {
    label: "Add to Queue",
    color: "rgb(var(--accent) / 0.78)",
    icon: <QueueIcon className="text-[20px]" />,
    run: (track) => {
      if (onAdd) onAdd(track);
      else useJamStore.getState().personalAdd(track, false);
      toast("Added to Queue");
    },
  };

  // ---- direct DOM writes (no React render while swiping)
  const paint = (x: number) => {
    const row = rowRef.current;
    const root = rootRef.current;
    if (!row || !root) return;
    row.style.transform = `translate3d(${x}px,0,0)`;
    root.dataset.side = x > 0.5 ? "fav" : x < -0.5 ? "queue" : "";
    root.style.setProperty("--reveal", String(Math.min(1, Math.abs(x) / 120)));
    root.dataset.full = Math.abs(x) > (root.offsetWidth || 360) * 0.45 ? "1" : "";
  };
  const setNow = (x: number) => {
    offset.current = x;
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      paint(offset.current);
    });
  };
  /** Spring-like settle to `to`; duration follows the release velocity. */
  const settle = (to: number, velocity = 0) => {
    const row = rowRef.current;
    if (!row) return;
    if (raf.current) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    }
    anim.current?.cancel();
    const from = offset.current;
    offset.current = to;
    const dist = Math.abs(to - from);
    const ms = Math.max(220, Math.min(420, 360 - Math.abs(velocity) * 60 + dist * 0.2));
    paint(to);
    if (dist < 0.5) return;
    anim.current = row.animate(
      [{ transform: `translate3d(${from}px,0,0)` }, { transform: `translate3d(${to}px,0,0)` }],
      { duration: ms, easing: SPRING },
    );
    const a = anim.current;
    a.onfinish = () => {
      if (anim.current === a) anim.current = null;
    };
    if (to === 0) {
      // Keep the revealed side painted until the row has covered it.
      const root = rootRef.current;
      if (root) {
        root.dataset.side = from > 0 ? "fav" : "queue";
        a.finished.then(
          () => {
            if (offset.current === 0 && rootRef.current) rootRef.current.dataset.side = "";
          },
          () => undefined,
        );
      }
    }
  };

  // Only one row open at a time.
  React.useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent).detail !== t.id && offset.current !== 0) settle(0);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.id]);

  const favourite = () => {
    const was = likedRef.current;
    toggleLike(t);
    hapticLight("medium");
    toast(was ? "Removed from Favourites" : "Added to Favourites");
  };
  const runLeft = () => {
    hapticLight("medium");
    left.run(t);
  };
  const clearLong = () => {
    if (longTimer.current) window.clearTimeout(longTimer.current);
    longTimer.current = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    anim.current?.cancel();
    anim.current = null;
    g.current = {
      x: e.clientX,
      y: e.clientY,
      base: offset.current,
      id: e.pointerId,
      axis: null,
      moved: false,
      lastX: e.clientX,
      lastT: e.timeStamp,
      v: 0,
    };
    clearLong();
    longTimer.current = window.setTimeout(() => {
      const s = g.current;
      if (s && !s.moved && s.axis === null) {
        suppressClick.current = true;
        hapticLight("medium");
        g.current = null;
        settle(0);
        openMenu(t);
      }
    }, 450);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      s.moved = true;
      clearLong();
    }
    if (s.axis === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      s.axis = Math.abs(dx) > Math.abs(dy) * 1.3 ? "x" : "y";
      if (s.axis === "y") {
        g.current = null;
        return;
      }
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(s.id);
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: t.id }));
      rootRef.current?.setAttribute("data-dragging", "1");
    }
    if (s.axis !== "x") return;
    const dt = Math.max(1, e.timeStamp - s.lastT);
    s.v = (e.clientX - s.lastX) / dt; // px per ms
    s.lastX = e.clientX;
    s.lastT = e.timeStamp;
    const w = rootRef.current?.offsetWidth ?? 360;
    let next = s.base + dx;
    const max = w * 0.7;
    if (Math.abs(next) > max) next = Math.sign(next) * (max + (Math.abs(next) - max) * 0.25);
    // Haptic tick exactly once when crossing the full-swipe point.
    const wasFull = Math.abs(offset.current) > w * 0.45;
    const isFull = Math.abs(next) > w * 0.45;
    if (isFull !== wasFull) hapticLight("selection");
    setNow(next);
  };

  const onPointerUp = () => {
    clearLong();
    const s = g.current;
    g.current = null;
    rootRef.current?.removeAttribute("data-dragging");
    if (!s || s.axis !== "x") return;
    suppressClick.current = true;
    const w = rootRef.current?.offsetWidth ?? 360;
    const full = w * 0.45;
    const x = offset.current;
    const fling = Math.abs(s.v) > 0.9;
    if (x > full || (fling && s.v > 0 && x > 60)) {
      favourite();
      settle(0, s.v);
    } else if (x < -full || (fling && s.v < 0 && x < -60)) {
      runLeft();
      settle(0, s.v);
    } else if (x > 44) {
      settle(OPEN_W, s.v);
    } else if (x < -44) {
      settle(-OPEN_W, s.v);
    } else {
      settle(0, s.v);
    }
  };

  const onPointerCancel = () => {
    clearLong();
    g.current = null;
    rootRef.current?.removeAttribute("data-dragging");
    if (Math.abs(offset.current) !== OPEN_W) settle(0);
  };

  return (
    <div
      ref={rootRef}
      className="song-row swipe-row relative overflow-hidden anim-rise-in"
      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Underlays: fixed size, revealed by the row sliding over them. */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={liked ? "Unfavourite" : "Favourite"}
        className="swipe-under swipe-fav absolute inset-0 flex items-center justify-start pl-7 text-white"
        style={{ background: "#D9546B" }}
        onClick={() => {
          favourite();
          settle(0);
        }}
      >
        <HeartIcon
          className="swipe-icon text-[22px]"
          fill={liked ? "none" : "currentColor"}
          stroke="currentColor"
          strokeWidth={liked ? 2 : 0}
        />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={left.label}
        className="swipe-under swipe-queue absolute inset-0 flex items-center justify-end pr-5 gap-1.5 text-white"
        style={{ background: left.color }}
        onClick={() => {
          runLeft();
          settle(0);
        }}
      >
        <span className="swipe-label text-[13px] font-semibold whitespace-nowrap">{left.label}</span>
        <span className="swipe-icon shrink-0 flex">{left.icon}</span>
      </button>
      <article
        ref={rowRef}
        style={{ touchAction: "pan-y", background: "rgb(var(--canvas))" }}
        className="swipe-front relative group flex items-center gap-3 min-h-[64px] py-[13px] cursor-pointer"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          if (offset.current !== 0) {
            settle(0);
            return;
          }
          const meta = getDownload(t.id);
          onPlay(meta ? downloadedTrack(meta) : t);
        }}
      >
        <span className="thumb-36 relative">
          <img
            src={t.thumbnail}
            alt=""
            className="absolute inset-0 block h-full w-full object-cover"
            loading="lazy"
            decoding="async"
            draggable={false}
            width={36}
            height={36}
          />
          {isCurrent && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/45">
              <NowPlayingBars playing={playing} />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className={`row-title truncate ${isCurrent ? "!text-accent-text" : ""}`}>{t.title}</div>
          <div className="row-sub truncate">{t.artist}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            className="btn-icon !p-1.5 w-8 h-8 shrink-0"
            aria-label={dlPct != null ? `Downloading ${dlPct}%` : isDl ? "Downloaded — available offline" : "Download song for offline"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={async (e) => {
              e.stopPropagation();
              if (dlPct != null || isDl) return;
              setDlPct(0);
              try {
                await downloadTrack(t, (pct) => setDlPct(pct));
                setIsDl(true);
              } catch {
                /* failed — stay undownloaded */
              } finally {
                setDlPct(null);
              }
            }}
          >
            {dlPct != null ? (
              <span className="text-[10px] font-semibold text-accent-text tabular-nums">{dlPct}%</span>
            ) : isDl ? (
              <CheckIcon className="text-accent-text text-base" />
            ) : (
              <DownloadIcon className="text-ink-tertiary text-[18px]" />
            )}
          </button>
          {showMenuButton ? (
            <button
              className="btn-icon w-8 h-8 shrink-0 text-ink-secondary text-[20px] leading-none"
              aria-label={`More actions for ${t.title}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                openMenu(t);
              }}
            >
              &middot;&middot;&middot;
            </button>
          ) : (
            <span className="row-meta w-8 text-right">
              {Math.floor((t.durationSec || 0) / 60)}:{((t.durationSec || 0) % 60).toString().padStart(2, "0")}
            </span>
          )}
        </div>
        <span className="list-sep" aria-hidden="true" />
      </article>
    </div>
  );
}

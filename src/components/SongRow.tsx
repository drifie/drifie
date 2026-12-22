// Song row used by every song list (Top Songs, search, Library, albums,
// playlists, artist pages). Row design unchanged; behaviour:
//
//  - Swipe RIGHT = Favourite / Unfavourite (soft red, heart).
//  - Swipe LEFT  = Add to Queue (muted theme colour), or a custom action
//    (playlists use it for "Remove").
//  - The action fills ONLY the uncovered strip beside the row; the row slides
//    over it and its text never overlaps the action.
//  - Partial swipe (> 44 px) snaps open showing a button; tapping it runs the
//    action. Full swipe (> 45% of the width) runs it at once and springs back.
//  - Axis lock: vertical movement first = page scroll (touch-action: pan-y,
//    the browser cancels our gesture), so scrolling never swipes.
//  - Long press (450 ms, no movement) = context menu. Rows are never text
//    selectable and never show the iOS Copy / Look Up callout.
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

  const [offset, setOffset] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const [dlPct, setDlPct] = React.useState<number | null>(null);
  const [isDl, setIsDl] = React.useState<boolean>(() => !!getDownload(t.id));
  const rowRef = React.useRef<HTMLDivElement | null>(null);
  const g = React.useRef<{
    x: number;
    y: number;
    axis: "x" | "y" | null;
    base: number;
    id: number;
    moved: boolean;
  } | null>(null);
  const longTimer = React.useRef<number | null>(null);
  const suppressClick = React.useRef(false);

  React.useEffect(() => {
    const sync = () => setIsDl(!!getDownload(t.id));
    sync();
    window.addEventListener("drifie:downloads", sync);
    return () => window.removeEventListener("drifie:downloads", sync);
  }, [t.id]);

  // Only one row open at a time.
  React.useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent).detail !== t.id) setOffset(0);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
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

  const favourite = () => {
    toggleLike(t);
    hapticLight("medium");
    toast(liked ? "Removed from Favourites" : "Added to Favourites");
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
    g.current = { x: e.clientX, y: e.clientY, axis: null, base: offset, id: e.pointerId, moved: false };
    clearLong();
    longTimer.current = window.setTimeout(() => {
      const s = g.current;
      if (s && !s.moved && s.axis === null) {
        suppressClick.current = true;
        hapticLight("medium");
        g.current = null;
        setOffset(0);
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
      setDragging(true);
    }
    if (s.axis !== "x") return;
    const w = rowRef.current?.offsetWidth ?? 360;
    let next = s.base + dx;
    // Rubber band past the full-swipe point.
    const max = w * 0.7;
    if (Math.abs(next) > max) next = Math.sign(next) * (max + (Math.abs(next) - max) * 0.25);
    setOffset(next);
  };

  const onPointerUp = () => {
    clearLong();
    const s = g.current;
    g.current = null;
    setDragging(false);
    if (!s || s.axis !== "x") return;
    suppressClick.current = true;
    const w = rowRef.current?.offsetWidth ?? 360;
    const full = w * 0.45;
    if (offset > full) {
      favourite();
      setOffset(0);
    } else if (offset < -full) {
      runLeft();
      setOffset(0);
    } else if (offset > 44) {
      setOffset(OPEN_W);
    } else if (offset < -44) {
      setOffset(-OPEN_W);
    } else {
      setOffset(0);
    }
  };

  const onPointerCancel = () => {
    clearLong();
    g.current = null;
    setDragging(false);
    if (Math.abs(offset) !== OPEN_W) setOffset(0);
  };

  const reveal = Math.abs(offset);
  const showLabel = reveal > 112;

  return (
    <div
      ref={rowRef}
      className="song-row relative overflow-hidden anim-rise-in"
      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Favourite: only the strip uncovered on the left */}
      {offset > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={liked ? "Unfavourite" : "Favourite"}
          className="absolute left-0 top-0 bottom-0 flex items-center justify-center text-white"
          style={{ width: reveal, background: "#D9546B" }}
          onClick={() => {
            favourite();
            setOffset(0);
          }}
        >
          <HeartIcon
            className="text-[22px] shrink-0"
            fill={liked ? "none" : "currentColor"}
            stroke="currentColor"
            strokeWidth={liked ? 2 : 0}
            style={{ transform: `scale(${Math.min(1.15, 0.6 + reveal / 160)})` }}
          />
        </button>
      )}
      {/* Add to Queue (or custom): only the strip uncovered on the right */}
      {offset < 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={left.label}
          className="absolute right-0 top-0 bottom-0 flex items-center justify-center gap-1.5 text-white overflow-hidden"
          style={{ width: reveal, background: left.color }}
          onClick={() => {
            runLeft();
            setOffset(0);
          }}
        >
          <span className="shrink-0 flex">{left.icon}</span>
          {showLabel && <span className="text-[13px] font-semibold whitespace-nowrap">{left.label}</span>}
        </button>
      )}
      <article
        style={{ transform: `translate3d(${offset}px,0,0)`, touchAction: "pan-y" }}
        className={`relative group bg-canvas flex items-center gap-3 min-h-[64px] py-[13px] cursor-pointer ${
          dragging ? "" : "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          if (offset !== 0) {
            setOffset(0);
            return;
          }
          const meta = getDownload(t.id);
          onPlay(meta ? downloadedTrack(meta) : t);
        }}
      >
        <span className="thumb-36 relative">
          <img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" loading="lazy" draggable={false} />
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

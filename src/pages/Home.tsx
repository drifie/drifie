import React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { LOCAL_TRACKS } from "../lib/localTracks";
import type { Track } from "../lib/types";
import { PlayIcon, SearchIcon, XIcon, GroupIcon, ChevronRightIcon } from "../components/icons";

const fmtDur = (sec: number) => `${Math.floor((sec || 0) / 60)}:${((sec || 0) % 60).toString().padStart(2, "0")}`;

// Home list row: tap plays, slide right adds to queue.
function HomeListRow({
  t,
  index,
  onPlay,
  onAdd,
}: {
  t: Track;
  index: number;
  onPlay: (t: Track) => void;
  onAdd: (t: Track) => void;
}) {
  const [offset, setOffset] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const startRef = React.useRef<{ x: number; y: number; disabled: boolean; maxDx: number } | null>(null);
  const swipedRef = React.useRef(false);

  const handleDown = (e: React.PointerEvent) => {
    startRef.current = { x: e.clientX, y: e.clientY, disabled: false, maxDx: 0 };
    swipedRef.current = false;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const handleMove = (e: React.PointerEvent) => {
    const s = startRef.current;
    if (!s || s.disabled) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dy) > 64 && Math.abs(dy) > Math.abs(dx) * 1.6) {
      s.disabled = true;
      setDragging(false);
      setOffset(0);
      return;
    }
    if (dx > 0) {
      s.maxDx = Math.max(s.maxDx, dx);
      setDragging(true);
      setOffset(Math.min(dx, 120));
    }
  };
  const handleEnd = (e: React.PointerEvent) => {
    const s = startRef.current;
    startRef.current = null;
    setDragging(false);
    if (s && !s.disabled && Math.max(s.maxDx, e.clientX - s.x) > 40) {
      swipedRef.current = true;
      onAdd(t);
    }
    setOffset(0);
  };

  return (
    <div
      className="relative overflow-hidden anim-rise-in"
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
    >
      <div className="absolute inset-0 bg-accent text-white flex items-center pl-1 gap-1.5">
        <span className="text-lg leading-none font-bold">+</span>
        <span className="text-[13px] font-semibold">Add to queue</span>
      </div>
      <article
        style={{
          transform: `translateX(${offset}px)`,
          touchAction: "pan-y",
        }}
        className={`relative group bg-canvas flex items-center gap-3 min-h-[64px] py-[13px] press cursor-pointer ${
          dragging ? "" : "transition-transform duration-200"
        }`}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
        onClick={() => {
          if (swipedRef.current) {
            swipedRef.current = false;
            return;
          }
          onPlay(t);
        }}
      >
        <span className="thumb-36">
          <img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="row-title truncate" title={t.title}>{t.title}</div>
          <div className="row-sub truncate" title={t.artist}>{t.artist}</div>
        </div>
        <span className="row-meta shrink-0">{fmtDur(t.durationSec)}</span>
        <div className="hidden sm:flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            className="btn-circle btn-circle-md w-8 h-8"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(t);
            }}
            aria-label="Play"
          >
            <PlayIcon className="text-[15px]" />
          </button>
          <button
            className="btn-icon !p-1.5 text-ink-secondary hover:text-accent-text"
            onClick={(e) => {
              e.stopPropagation();
              onAdd(t);
            }}
            aria-label="Add to queue"
            title="Add to queue"
          >
            +
          </button>
        </div>
        <span className="list-sep" aria-hidden="true" />
      </article>
    </div>
  );
}

function HistoryRow({
  title,
  entries,
  showPlays = false,
  onPlay,
}: {
  title: string;
  entries: { track: Track; plays: number }[];
  showPlays?: boolean;
  onPlay: (t: Track) => void;
}) {
  return (
    <section className="mb-6">
      <h3 className="title-22 mb-3">{title}</h3>
      <div className="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 no-scrollbar">
        {entries.map((e, i) => (
          <button
            key={e.track.id}
            onClick={() => onPlay(e.track)}
            style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
            className="w-32 sm:w-36 shrink-0 text-left press-opacity anim-rise-in"
          >
            <span className="relative block">
              <img
                src={e.track.thumbnail}
                alt=""
                className="w-full aspect-square object-cover rounded-[10px] bg-fill ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
                loading="lazy"
              />
              {showPlays && (
                <span className="lg absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-[11px] font-semibold text-ink-primary">
                  #{i + 1}
                </span>
              )}
            </span>
            <span className="block mt-2 text-[14px] leading-[19px] font-semibold tracking-[-0.1px] text-ink-primary truncate">{e.track.title}</span>
            <span className="block text-[13px] leading-[18px] text-ink-secondary truncate">{e.track.artist}</span>
            {showPlays && (
              <span className="block text-[12px] leading-[16px] text-ink-tertiary">
                {e.plays} {e.plays === 1 ? "play" : "plays"}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const nav = useNavigate();
  const { search, searchResults, personalAdd, history, searchedTerms } = useJamStore();
  const customTrack = LOCAL_TRACKS[0];
  const [q, setQ] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  // Initial browse.
  React.useEffect(() => {
    search("Top songs 2026", { record: false });
  }, [search]);

  // Debounced auto-search as the user types.
  React.useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        await search(trimmed);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(t);
      setLoading(false);
    };
  }, [q, search]);

  // Cmd/Ctrl+K focuses search.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === inputRef.current) {
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await search(q.trim() || "Pink Floyd greatest hits");
    } finally {
      setLoading(false);
    }
  }

  const showEmpty = q.trim().length > 0 && searchResults.length === 0 && !loading;
  const showInitial = q.trim().length === 0;
  const mostListened = [...history]
    .sort((a, b) => b.plays - a.plays || b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 10);
  const recentlyPlayed = [...history]
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 8);

  return (
    <div>
      <div className="pb-4">
        <h2 className="large-title !pb-0">Listen Now</h2>
      </div>

      {/* Mobile-only entry point: on big screens the sidebar + topbar
          already expose the Jam lobby, but on phones both are hidden. */}
      <button
        onClick={() => nav("/jam")}
        className="md:hidden mb-4 w-full flex items-center gap-3 bg-surface rounded-[16px] px-4 h-[52px] press"
      >
        <span className="inline-flex items-center justify-center shrink-0 text-accent">
          <GroupIcon className="text-[20px]" />
        </span>
        <span className="flex-1 text-left text-[16px] leading-[22px] font-semibold tracking-[-0.2px] text-ink-primary">
          Start or join a jam
        </span>
        <ChevronRightIcon className="text-[14px] text-ink-tertiary" />
      </button>

      <form onSubmit={onSubmit} className="search-pill mb-2.5">
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <input
          ref={inputRef}
          placeholder="What do you want to play?"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {q && (
          <button
            type="button"
            className="btn-icon !p-1 text-ink-secondary hover:text-ink-primary shrink-0"
            onClick={() => {
              setQ("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <XIcon className="text-sm" />
          </button>
        )}
        {loading ? (
          <span
            className="inline-block w-4 h-4 rounded-full border-2 border-ink-secondary border-t-transparent animate-spin shrink-0"
            aria-label="Loading"
          />
        ) : (
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/10 text-[10px] text-ink-secondary font-mono shrink-0">
            ⌘K
          </kbd>
        )}
      </form>

      {showInitial && searchedTerms.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {searchedTerms.slice(0, 6).map((s) => (
            <button key={s.query} className="chip" onClick={() => setQ(s.query)}>
              {s.query}
            </button>
          ))}
        </div>
      )}

      {showInitial && recentlyPlayed.length > 0 && (
        <div className="mt-4">
          <HistoryRow
            title="Recently Played"
            entries={recentlyPlayed}
            onPlay={(t) => personalAdd(t, true)}
          />
        </div>
      )}
      {showInitial && mostListened.length > 0 && (
        <div className="mt-2">
          <HistoryRow
            title="Most Listened"
            entries={mostListened}
            showPlays
            onPlay={(t) => personalAdd(t, true)}
          />
        </div>
      )}

      {showInitial && customTrack && (
        <button
          onClick={() => personalAdd(customTrack, true)}
          className="w-full flex items-center gap-3 bg-surface rounded-[16px] p-2.5 mb-6 text-left press-opacity anim-rise-in"
        >
          <img
            src={customTrack.thumbnail}
            alt=""
            className="w-14 h-14 rounded-[10px] object-cover bg-fill shrink-0"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] leading-[16px] font-semibold text-accent-text">Custom song</span>
            <span className="block text-[16px] leading-[21px] font-semibold tracking-[-0.2px] text-ink-primary truncate">{customTrack.title}</span>
            <span className="block text-[13px] leading-[18px] text-ink-secondary truncate">{customTrack.artist} · in-app MP3</span>
          </span>
          <span className="btn-circle btn-circle-lg w-11 h-11 shrink-0">
            <PlayIcon className="text-lg ml-0.5" />
          </span>
        </button>
      )}

      {showInitial && (
        <section className="mb-6">
          <h3 className="title-22 mb-3">Made For You</h3>
          <div className="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 no-scrollbar">
            {[
              { title: "Daily Mix 1", bg: "#d63a4f", q: "top punjabi songs 2026" },
              { title: "Discover Weekly", bg: "#3d5a80", q: "new punjabi songs 2026" },
              { title: "Release Radar", bg: "#2f6f62", q: "latest hindi songs 2026" },
              { title: "Chill Mix", bg: "#8a5a2b", q: "chill lofi songs" },
            ].map((c, i) => (
              <button
                key={c.title}
                style={{ animationDelay: `${i * 45}ms` }}
                onClick={() => setQ(c.q)}
                className="w-36 sm:w-40 shrink-0 text-left group anim-rise-in press-opacity"
              >
                <span className="relative block">
                  <span
                    className="flex flex-col justify-between w-full aspect-square rounded-[10px] p-3 text-white"
                    style={{ backgroundColor: c.bg }}
                  >
                    <span className="text-[11px] font-semibold opacity-80">drifie</span>
                    <span className="text-[19px] font-bold leading-[1.1] tracking-[-0.01em]">{c.title}</span>
                  </span>
                  <span className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-white text-accent flex items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition">
                    <PlayIcon className="text-sm ml-0.5" />
                  </span>
                </span>
                <span className="block mt-2 text-[14px] leading-[19px] font-semibold tracking-[-0.1px] text-ink-primary truncate">{c.title}</span>
                <span className="block text-[13px] leading-[18px] text-ink-secondary">By drifie</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex items-center justify-between mb-2 gap-2 mt-5">
        <h3 className="title-22 truncate">
          {showInitial ? "Trending" : `Results for "${q.trim()}"`}
        </h3>
        <div className="seg-pill shrink-0" role="tablist" aria-label="Layout">
          <button
            type="button"
            role="tab"
            aria-selected={view === "grid"}
            data-on={view === "grid"}
            className="seg-item"
            onClick={() => setView("grid")}
          >
            Grid
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "list"}
            data-on={view === "list"}
            className="seg-item"
            onClick={() => setView("list")}
          >
            List
          </button>
        </div>
      </div>

      {showEmpty ? (
        <div className="empty-wrap">
          <div className="empty-icon">
            <SearchIcon className="text-[26px]" />
          </div>
          <p className="empty-title">No matches</p>
          <p className="empty-msg">Try different keywords or one of the trending searches.</p>
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-5 mt-3">
          {searchResults.map((t, i) => (
            <article
              key={t.id}
              style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
              className="tile group cursor-pointer anim-rise-in press-opacity"
              onClick={() => personalAdd(t, true)}
            >
              <div className="relative">
                <img
                  src={t.thumbnail}
                  alt=""
                  className="w-full aspect-square object-cover rounded-[10px] bg-fill ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
                  loading="lazy"
                />
                <button
                  className="btn-circle btn-circle-lg absolute bottom-2 right-2 w-10 h-10 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition"
                  onClick={(e) => {
                    e.stopPropagation();
                    personalAdd(t, true);
                  }}
                  aria-label={`Play ${t.title}`}
                >
                  <PlayIcon className="text-lg ml-0.5" />
                </button>
              </div>
              <div className="mt-2">
                <div className="text-[15px] leading-[20px] font-semibold tracking-[-0.2px] text-ink-primary truncate" title={t.title}>{t.title}</div>
                <div className="text-[13px] leading-[18px] text-ink-secondary truncate" title={t.artist}>{t.artist}</div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div>
          {searchResults.map((t, i) => (
            <HomeListRow
              key={t.id}
              t={t}
              index={i}
              onPlay={(track) => personalAdd(track, true)}
              onAdd={(track) => personalAdd(track, false)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

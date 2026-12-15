import React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { LOCAL_TRACKS } from "../lib/localTracks";
import type { Track } from "../lib/types";
import { PlayIcon, PauseIcon, SearchIcon, XIcon, GroupIcon, HeartIcon } from "../components/icons";

const HistoryIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </svg>
);

const WindIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
    <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
    <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
  </svg>
);

const ZapIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
  </svg>
);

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
      <div className="absolute inset-0 bg-brand text-white flex items-center pl-4 gap-1.5">
        <span className="text-lg leading-none font-bold">+</span>
        <span className="text-[13px] font-semibold">Add to queue</span>
      </div>
      <article
        style={{
          transform: `translateX(${offset}px)`,
          backgroundColor: "rgb(var(--spotify-bg))",
          touchAction: "pan-y",
        }}
        className={`relative grid grid-cols-[1fr_auto_auto] gap-3 items-center px-2 py-2.5 border-b border-black/[0.08] dark:border-white/10 hover:bg-black/[0.03] group cursor-pointer ${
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
        <div className="flex items-center gap-3 min-w-0">
          <span className="relative block w-12 h-12 rounded-[10px] overflow-hidden ring-1 ring-black/10 dark:ring-white/10 shrink-0 bg-black/5 dark:bg-white/10">
            <img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-medium text-ink-primary" title={t.title}>{t.title}</div>
            <div className="text-sm text-ink-secondary truncate" title={t.artist}>{t.artist}</div>
          </div>
        </div>
        <span className="text-xs text-ink-secondary tabular-nums">
          {Math.floor((t.durationSec || 0) / 60)}:{((t.durationSec || 0) % 60).toString().padStart(2, "0")}
        </span>
        <div className="flex items-center gap-1">
          <button
            className="btn-circle-md opacity-0 group-hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(t);
            }}
            aria-label="Play"
          >
            <PlayIcon className="text-base" />
          </button>
          <button
            className="btn-icon text-ink-secondary hover:text-brand !p-1.5 opacity-0 group-hover:opacity-100"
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
    <section className="mb-6 sm:mb-8">
      <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">{title}</h3>
      <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
        {entries.map((e, i) => (
          <button
            key={e.track.id}
            onClick={() => onPlay(e.track)}
            style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
            className="w-32 sm:w-36 shrink-0 text-left active:scale-95 transition anim-rise-in"
          >
            <span className="relative block">
              <img
                src={e.track.thumbnail}
                alt=""
                className="w-full aspect-square object-cover rounded-[14px] shadow-card ring-1 ring-black/5 dark:ring-white/10"
                loading="lazy"
              />
              {showPlays && (
                <span className="glass-chip absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-[11px] font-bold text-ink-primary">
                  #{i + 1}
                </span>
              )}
            </span>
            <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate">{e.track.title}</span>
            <span className="block text-[13px] text-ink-secondary truncate">{e.track.artist}</span>
            {showPlays && (
              <span className="block text-[11px] text-ink-secondary">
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
  const { search, searchResults, personalAdd, history, liked, searchedTerms } = useJamStore();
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
    <div className="pt-2">
      <h2 className="text-[32px] sm:text-4xl font-bold tracking-tight text-ink-primary mb-4 sm:mb-6">Listen Now</h2>

      {/* Mobile-only entry point: on big screens the sidebar + topbar
          already expose the Jam lobby, but on phones both are hidden. */}
      <button
        onClick={() => nav("/jam")}
        className="md:hidden mb-4 w-full flex items-center gap-3 bg-gradient-to-r from-brand to-brand-accent text-white rounded-[20px] px-4 py-3.5 font-semibold shadow-popover active:scale-95 transition"
      >
        <GroupIcon className="text-xl shrink-0" />
        <span className="flex-1 text-left">Start or join a jam</span>
        <span className="text-sm opacity-70">→</span>
      </button>

      <form onSubmit={onSubmit} className="search-pill mb-2">
        <SearchIcon className="text-ink-secondary text-base shrink-0" />
        <input
          ref={inputRef}
          placeholder="What do you want to play?"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0"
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
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded-md bg-white/70 dark:bg-white/10 ring-1 ring-black/10 dark:ring-white/15 text-[10px] text-ink-secondary font-mono shrink-0">
            ⌘K
          </kbd>
        )}
      </form>

      {showInitial && searchedTerms.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4 sm:mb-6">
          {searchedTerms.slice(0, 6).map((s) => (
            <button
              key={s.query}
              className="glass-chip px-3.5 py-1.5 rounded-full text-sm text-ink-primary transition active:scale-95"
              onClick={() => setQ(s.query)}
            >
              {s.query}
            </button>
          ))}
        </div>
      )}

      {showInitial && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6 sm:mb-8 anim-rise-in">
          <button
            onClick={() => nav("/liked")}
            className="flex items-center gap-3 glass rounded-[16px] p-3 text-left active:scale-[0.98] transition"
          >
            <span
              className="relative overflow-hidden w-14 h-14 rounded-[14px] bg-gradient-to-br from-[#ff8fa3] via-[#fa2d48] to-[#c9183a] flex items-center justify-center text-white shrink-0 ring-1 ring-white/25"
              style={{ boxShadow: "0 10px 22px -6px rgba(250,45,72,0.55), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -8px 14px rgba(0,0,0,0.20)" }}
            >
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
              <svg viewBox="0 0 24 24" className="relative w-7 h-7" fill="currentColor" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.35))" }} aria-hidden="true">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink-primary truncate">Liked Songs</span>
              <span className="block text-xs text-ink-secondary">Playlist • {liked.length} songs</span>
            </span>
          </button>
          <button
            onClick={() => {
              if (history[0]) personalAdd(history[0].track, true);
            }}
            className="flex items-center gap-3 glass rounded-[16px] p-3 text-left active:scale-[0.98] transition"
          >
            <span
              className="relative overflow-hidden w-14 h-14 rounded-[14px] bg-gradient-to-br from-[#7dd3fc] via-[#2196f3] to-[#1d4ed8] flex items-center justify-center text-white shrink-0 ring-1 ring-white/25"
              style={{ boxShadow: "0 10px 22px -6px rgba(33,150,243,0.55), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -8px 14px rgba(0,0,0,0.20)" }}
            >
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
              <svg viewBox="0 0 24 24" className="relative w-7 h-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.35))" }} aria-hidden="true">
                <circle cx="12" cy="12" r="8.5" />
                <path d="M12 7.5V12l3.5 2" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink-primary truncate">Recently Played</span>
              <span className="block text-xs text-ink-secondary">Playlist • {history.length} songs</span>
            </span>
          </button>
          <button
            onClick={() => setQ("chill lofi songs")}
            className="flex items-center gap-3 glass rounded-[16px] p-3 text-left active:scale-[0.98] transition"
          >
            <span
              className="relative overflow-hidden w-14 h-14 rounded-[14px] bg-gradient-to-br from-[#6ee7a8] via-[#22c784] to-[#14b8a6] flex items-center justify-center text-white shrink-0 ring-1 ring-white/25"
              style={{ boxShadow: "0 10px 22px -6px rgba(34,199,132,0.55), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -8px 14px rgba(0,0,0,0.20)" }}
            >
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
              <svg viewBox="0 0 24 24" className="relative w-7 h-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.35))" }} aria-hidden="true">
                <path d="M3 8h9a3 3 0 1 0-3-3" />
                <path d="M2 12h13a3 3 0 1 1-3 3" />
                <path d="M3 16h6" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink-primary truncate">Chill Mix</span>
              <span className="block text-xs text-ink-secondary">Playlist • by drifie</span>
            </span>
          </button>
          <button
            onClick={() => setQ("workout motivational songs")}
            className="flex items-center gap-3 glass rounded-[16px] p-3 text-left active:scale-[0.98] transition"
          >
            <span
              className="relative overflow-hidden w-14 h-14 rounded-[14px] bg-gradient-to-br from-[#d8b4fe] via-[#ec4899] to-[#f43f5e] flex items-center justify-center text-white shrink-0 ring-1 ring-white/25"
              style={{ boxShadow: "0 10px 22px -6px rgba(236,72,153,0.55), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -8px 14px rgba(0,0,0,0.20)" }}
            >
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
              <svg viewBox="0 0 24 24" className="relative w-7 h-7" fill="currentColor" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.35))" }} aria-hidden="true">
                <path d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink-primary truncate">Workout</span>
              <span className="block text-xs text-ink-secondary">Playlist • by drifie</span>
            </span>
          </button>
        </div>
      )}

      {showInitial && customTrack && (
        <button
          onClick={() => personalAdd(customTrack, true)}
          className="w-full flex items-center gap-3 glass rounded-[20px] p-3 mb-6 sm:mb-8 text-left active:scale-[0.99] transition anim-rise-in"
        >
          <img
            src={customTrack.thumbnail}
            alt=""
            className="w-14 h-14 rounded-[12px] object-cover ring-1 ring-black/10 dark:ring-white/10 shrink-0"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] uppercase tracking-[0.18em] font-bold text-brand">Custom Song</span>
            <span className="block text-[16px] font-bold text-ink-primary truncate mt-0.5">{customTrack.title}</span>
            <span className="block text-sm text-ink-secondary truncate">{customTrack.artist} • in-app MP3</span>
          </span>
          <span className="btn-circle-lg w-11 h-11 shrink-0">
            <PlayIcon className="text-lg ml-0.5" />
          </span>
        </button>
      )}

      {showInitial && (
        <>
          {mostListened.length > 0 ? (
            <HistoryRow
              title="Most Listened"
              entries={mostListened}
              showPlays
              onPlay={(t) => personalAdd(t, true)}
            />
          ) : (
            <section className="mb-6 sm:mb-8">
              <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">Most Listened</h3>
              <div className="glass rounded-[20px] p-5">
                <p className="font-semibold text-ink-primary">Nothing here yet</p>
                <p className="text-sm text-ink-secondary mt-0.5">
                  Songs you play most will show up here. Play a few songs and this list will fill up.
                </p>
              </div>
            </section>
          )}
          {recentlyPlayed.length > 0 && (
            <HistoryRow
              title="Recently Played"
              entries={recentlyPlayed}
              onPlay={(t) => personalAdd(t, true)}
            />
          )}
          <section className="mb-6 sm:mb-8">
            <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">Made For You</h3>
            <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
              {[
                { title: "Daily Mix 1", grad: "from-[#667eea] to-[#764ba2]", q: "top punjabi songs 2026" },
                { title: "Discover Weekly", grad: "from-[#f093fb] to-[#f5576c]", q: "new punjabi songs 2026" },
                { title: "Release Radar", grad: "from-[#4facfe] to-[#00f2fe]", q: "latest hindi songs 2026" },
                { title: "Chill Mix", grad: "from-[#43e97b] to-[#38f9d7]", q: "chill lofi songs" },
              ].map((c, i) => (
                <button
                  key={c.title}
                  style={{ animationDelay: `${i * 45}ms` }}
                  onClick={() => setQ(c.q)}
                  className="w-36 sm:w-40 shrink-0 text-left group anim-rise-in active:scale-95 transition"
                >
                  <span className="relative block">
                    <span
                      className={`block w-full aspect-square rounded-[14px] bg-gradient-to-br ${c.grad} shadow-card ring-1 ring-black/10 dark:ring-white/10`}
                    />
                    <span className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-brand text-white flex items-center justify-center shadow-popover opacity-0 group-hover:opacity-100 transition">
                      <PlayIcon className="text-sm ml-0.5" />
                    </span>
                  </span>
                  <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate">{c.title}</span>
                  <span className="block text-[13px] text-ink-secondary">By drifie</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      <div className="flex items-baseline justify-between mb-3 sm:mb-4 gap-2">
        <h3 className="text-[22px] font-bold tracking-tight text-ink-primary truncate">
          {showInitial ? "Trending" : `Results for "${q.trim()}"`}
        </h3>
        <div className="glass-chip flex items-center gap-0.5 p-0.5 rounded-full shrink-0">
          <button
            className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition ${view === "grid" ? "bg-white dark:bg-white/20 text-ink-primary shadow-card ring-1 ring-black/10 dark:ring-white/20" : "text-ink-secondary hover:text-ink-primary"}`}
            onClick={() => setView("grid")}
          >
            Grid
          </button>
          <button
            className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition ${view === "list" ? "bg-white dark:bg-white/20 text-ink-primary shadow-card ring-1 ring-black/10 dark:ring-white/20" : "text-ink-secondary hover:text-ink-primary"}`}
            onClick={() => setView("list")}
          >
            List
          </button>
        </div>
      </div>

      {showEmpty ? (
        <div className="py-16 text-center text-ink-secondary">
          <p className="text-ink-primary font-semibold mb-1">No matches</p>
          <p className="text-sm">Try different keywords or one of the trending searches.</p>
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {searchResults.map((t, i) => (
            <article
              key={t.id}
              style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
              className="tile group cursor-pointer anim-rise-in"
              onClick={() => personalAdd(t, true)}
            >
              <div className="relative">
                <img
                  src={t.thumbnail}
                  alt=""
                  className="w-full aspect-square object-cover rounded-[14px] shadow-card ring-1 ring-black/5"
                  loading="lazy"
                />
                <button
                  className="btn-circle-lg absolute bottom-2 right-2 w-11 h-11 shadow-xl opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition"
                  onClick={(e) => {
                    e.stopPropagation();
                    personalAdd(t, true);
                  }}
                  aria-label={`Play ${t.title}`}
                >
                  <PlayIcon className="text-lg ml-0.5" />
                </button>
              </div>
              <div className="mt-2.5">
<div className="text-[15px] font-semibold text-ink-primary truncate" title={t.title}>{t.title}</div>
              <div className="text-sm text-ink-secondary truncate" title={t.artist}>{t.artist}</div>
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
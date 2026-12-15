import React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import type { Track } from "../lib/types";
import { PlayIcon, PauseIcon, SearchIcon, XIcon, GroupIcon } from "../components/icons";

const SUGGESTIONS = [
  "Pink Floyd",
  "King Crimson",
  "Tool",
  "Black Label Society",
  "Led Zeppelin",
  "Black Sabbath",
];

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
  const { search, searchResults, personalAdd, history } = useJamStore();
  const [q, setQ] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  // Initial browse.
  React.useEffect(() => {
    search("Pink Floyd greatest hits");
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

      {showInitial && (
        <div className="flex flex-wrap gap-2 mb-4 sm:mb-6">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              className="glass-chip px-3.5 py-1.5 rounded-full text-sm text-ink-primary transition active:scale-95"
              onClick={() => setQ(s)}
            >
              {s}
            </button>
          ))}
        </div>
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
              onDoubleClick={() => personalAdd(t, true)}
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
            <article
              key={t.id}
              style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
              className="grid grid-cols-[1fr_auto_auto] gap-3 items-center px-2 py-2.5 border-b border-black/[0.08] hover:bg-black/[0.03] group cursor-pointer anim-rise-in"
              onDoubleClick={() => personalAdd(t, true)}
            >
              <div className="flex items-center gap-3 min-w-0">
                <img src={t.thumbnail} alt="" className="w-12 h-12 rounded-[7px] object-cover ring-1 ring-black/5 shrink-0" />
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
                  onClick={() => personalAdd(t, true)}
                  aria-label="Play"
                >
                  <PlayIcon className="text-base" />
                </button>
                <button
                  className="btn-icon text-ink-secondary hover:text-ink-primary !p-1.5 opacity-0 group-hover:opacity-100"
                  onClick={() => personalAdd(t, false)}
                  aria-label="Add to queue"
                  title="Add to queue"
                >
                  +
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
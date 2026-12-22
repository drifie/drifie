import React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { LOCAL_TRACKS } from "../lib/localTracks";
import type { Track } from "../lib/types";
import { PlayIcon, SearchIcon, GroupIcon, ChevronRightIcon } from "../components/icons";
import { SongRow } from "../components/SongRow";
import { SearchScreenHost, useSearchSession } from "../components/SearchScreen";

const fmtDur = (sec: number) => `${Math.floor((sec || 0) / 60)}:${((sec || 0) % 60).toString().padStart(2, "0")}`;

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
  const search = useJamStore((s) => s.search);
  const browseResults = useJamStore((s) => s.browseResults);
  const personalAdd = useJamStore((s) => s.personalAdd);
  const history = useJamStore((s) => s.history);
  const customTrack = LOCAL_TRACKS[0];
  const [view, setView] = useState<"grid" | "list">("grid");
  // The shared search screen (same as the Search tab), opened over Home so
  // Home keeps its scroll position and state.
  const openSearch = useSearchSession((s) => s.openFrom);

  // Trending (browse) results: cached ones show at once, fresh ones replace them.
  React.useEffect(() => {
    search("Top songs 2026", { record: false, browse: true });
  }, [search]);

  // Cmd/Ctrl+K opens search.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch("home");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

      <button
        type="button"
        onClick={() => openSearch("home")}
        className="search-pill mb-5 w-full text-left"
        aria-label="Search songs, artists, albums and playlists"
      >
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <span className="text-ink-tertiary text-[17px] truncate">What do you want to play?</span>
      </button>

      {recentlyPlayed.length > 0 && (
        <div className="mt-4">
          <HistoryRow
            title="Recently Played"
            entries={recentlyPlayed}
            onPlay={(t) => personalAdd(t, true)}
          />
        </div>
      )}
      {mostListened.length > 0 && (
        <div className="mt-2">
          <HistoryRow
            title="Most Listened"
            entries={mostListened}
            showPlays
            onPlay={(t) => personalAdd(t, true)}
          />
        </div>
      )}

      {customTrack && (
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

      {(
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
                onClick={() => openSearch("home", c.q)}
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
          Trending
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

      {browseResults.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-5 mt-3" aria-label="Loading">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i}>
              <div className="w-full aspect-square rounded-[10px] bg-fill animate-pulse" />
              <div className="mt-2 h-4 w-3/4 rounded bg-fill animate-pulse" />
              <div className="mt-1.5 h-3 w-1/2 rounded bg-fill animate-pulse" />
            </div>
          ))}
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-5 mt-3">
          {browseResults.map((t, i) => (
            <article
              key={t.id}
              style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
              className="tile song-row group cursor-pointer anim-rise-in press-opacity"
              onClick={() => personalAdd(t, true)}
            >
              <div className="relative">
                <img
                  src={t.thumbnail}
                  alt=""
                  className="w-full aspect-square object-cover rounded-[10px] bg-fill ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
                  loading="lazy"
                  draggable={false}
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
                <div className="text-[15px] leading-[20px] font-semibold tracking-[-0.2px] text-ink-primary truncate">{t.title}</div>
                <div className="text-[13px] leading-[18px] text-ink-secondary truncate">{t.artist}</div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div>
          {browseResults.map((t, i) => (
            <SongRow key={t.id} t={t} index={i} onPlay={(track) => personalAdd(track, true)} />
          ))}
        </div>
      )}

      <SearchScreenHost origin="home" />
    </div>
  );
}

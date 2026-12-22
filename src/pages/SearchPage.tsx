import React from "react";
import { useState } from "react";
import { useJamStore } from "../lib/store";
import type { Track } from "../lib/types";
import { LOCAL_TRACKS } from "../lib/localTracks";
import { SearchIcon } from "../components/icons";
import { SearchScreenHost, useSearchSession } from "../components/SearchScreen";

const ChartIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M3 17l6-6 4 4 8-8" />
    <path d="M14 7h7v7" />
  </svg>
);
const DiscIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
  </svg>
);
const PodcastIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" {...p}>
    <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    <path d="M7.5 9.5a4 4 0 0 0 0 5M16.5 9.5a4 4 0 0 1 0 5M4.9 6.9a8 8 0 0 0 0 10.2M19.1 6.9a8 8 0 0 1 0 10.2" />
  </svg>
);
const MicIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="9" y="2" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);
const SmileIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9 10h.01M15 10h.01M8 14s1.5 2 4 2 4-2 4-2" />
  </svg>
);
const MusicNoteIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M9 18V5l10-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="16" cy="16" r="3" />
  </svg>
);

function TrackCards({
  title,
  tracks,
  onPlay,
}: {
  title: string;
  tracks: Track[];
  onPlay: (t: Track) => void;
}) {
  if (tracks.length === 0) return null;
  return (
    <section className="mb-6">
      <h3 className="title-22 mb-3">{title}</h3>
      <div className="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 no-scrollbar">
        {tracks.map((t) => (
          <button
            key={t.id}
            onClick={() => onPlay(t)}
            className="w-32 sm:w-36 shrink-0 text-left press-opacity"
          >
            <img
              src={t.thumbnail}
              alt=""
              className="w-full aspect-square object-cover rounded-[10px] bg-fill ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
              loading="lazy"
            />
            <span className="block mt-2 text-[14px] leading-[19px] font-semibold tracking-[-0.1px] text-ink-primary truncate">{t.title}</span>
            <span className="block text-[13px] leading-[18px] text-ink-secondary truncate">{t.artist}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// Song row: shared component (swipe favourite / add to queue, long-press menu).
export { SongRow } from "../components/SongRow";

export default function SearchPage() {
  const { personalAdd, history, searchedTerms } = useJamStore();
  // The ONE search screen (shared with Home).
  const openSearch = useSearchSession((s) => s.openFrom);

  const recentlyPlayed = [...history]
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 10)
    .map((e) => e.track);
  const mostListened = [...history]
    .sort((a, b) => b.plays - a.plays || b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 10)
    .map((e) => e.track);

  return (
    <div>
      <h2 className="large-title">Browse</h2>

      <button
        type="button"
        onClick={() => openSearch("search")}
        className="search-pill mb-5 w-full text-left"
        aria-label="Search songs, artists, albums and playlists"
      >
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <span className="text-ink-tertiary text-[17px] truncate">Songs, artists, playlists</span>
      </button>

      <TrackCards title="Recently Played" tracks={recentlyPlayed} onPlay={(t) => personalAdd(t, true)} />
      <TrackCards title="Most Listened" tracks={mostListened} onPlay={(t) => personalAdd(t, true)} />
      <TrackCards title="Custom Song" tracks={LOCAL_TRACKS} onPlay={(t) => personalAdd(t, true)} />

      <section className="mb-6">
        <h3 className="title-22 mb-3">Browse all</h3>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { title: "Podcasts", desc: "Listen to your favorite podcasts", bg: "#8e3fd6", icon: PodcastIcon, q: "punjabi podcast" },
            { title: "Charts", desc: "Top songs and albums", bg: "#e0533a", icon: ChartIcon, q: "top songs 2026" },
            { title: "New Releases", desc: "Latest music releases", bg: "#2f8f6a", icon: DiscIcon, q: "new punjabi songs 2026" },
            { title: "Concerts", desc: "Live events and concerts", bg: "#3a63c8", icon: MicIcon, q: "live concert punjabi songs" },
            { title: "Mood", desc: "Music for every mood", bg: "#d63a6a", icon: SmileIcon, q: "romantic hindi songs" },
            { title: "Genres", desc: "Explore by genre", bg: "#1f8aa8", icon: MusicNoteIcon, q: "punjabi pop songs" },
          ].map((c, i) => {
            const Icon = c.icon;
            return (
              <button
                key={c.title}
                onClick={() => openSearch("search", c.q)}
                style={{ animationDelay: `${i * 40}ms`, backgroundColor: c.bg }}
                className="relative overflow-hidden rounded-[16px] p-3.5 h-24 sm:h-28 text-left flex flex-col items-start justify-between press-opacity anim-rise-in"
                aria-label={`${c.title}: ${c.desc}`}
              >
                <Icon className="text-[20px] text-white/90" />
                <span className="block text-white text-[17px] leading-[22px] font-semibold tracking-[-0.2px]">{c.title}</span>
              </button>
            );
          })}
        </div>
      </section>

      {searchedTerms.length > 0 && (
        <section className="mb-6">
          <h3 className="title-22 mb-1">Recently Searched</h3>
          <div>
            {[...searchedTerms]
              .sort((a, b) => b.lastAt - a.lastAt)
              .slice(0, 8)
              .map((s) => (
                <button
                  key={s.query}
                  onClick={() => openSearch("search", s.query)}
                  className="song-row relative w-full flex items-center gap-3 min-h-[56px] py-3 press text-left"
                >
                  <SearchIcon className="text-ink-tertiary text-[18px] shrink-0" />
                  <span className="text-[16px] leading-[21px] tracking-[-0.2px] text-ink-primary truncate">{s.query}</span>
                  <span className="list-sep list-sep-flush" aria-hidden="true" />
                </button>
              ))}
          </div>
        </section>
      )}

      {recentlyPlayed.length === 0 && mostListened.length === 0 && (
        <div className="empty-wrap">
          <div className="empty-icon">
            <SearchIcon className="text-[26px]" />
          </div>
          <p className="empty-title">Nothing played yet</p>
          <p className="empty-msg">Play a few songs and your recently played songs will show up here.</p>
        </div>
      )}

      <SearchScreenHost origin="search" />
    </div>
  );
}

import React from "react";
import { useState } from "react";
import { useJamStore } from "../lib/store";
import type { Track } from "../lib/types";
import { useNavigate } from "react-router-dom";
import { getJioSaavnPlaylistSongs } from "../lib/jiosaavn";
import { LOCAL_TRACKS } from "../lib/localTracks";
import { SearchIcon, XIcon, DownloadIcon, CheckIcon } from "../components/icons";
import {
  downloadTrack,
  downloadedTrack,
  getDownload,
} from "../lib/downloads";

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
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" {...p}>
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
    <section className="mb-6 sm:mb-8">
      <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">{title}</h3>
      <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
        {tracks.map((t) => (
          <button
            key={t.id}
            onClick={() => onPlay(t)}
            className="w-32 sm:w-36 shrink-0 text-left active:scale-95 transition"
          >
            <img
              src={t.thumbnail}
              alt=""
              className="w-full aspect-square object-cover rounded-[14px] shadow-card ring-1 ring-black/10 dark:ring-white/10"
              loading="lazy"
            />
            <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate">{t.title}</span>
            <span className="block text-[13px] text-ink-secondary truncate">{t.artist}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// Song row with swipe-right to add to queue (no tap "+" button).
// Dragging right reveals a red "+ Add to queue" underlay; releasing
// past the threshold adds the track and springs the row back.
// A plain tap on the row still plays the song.
export function SongRow({
  t,
  index = 0,
  onPlay,
  onAdd,
}: {
  t: Track;
  index?: number;
  onPlay: (t: Track) => void;
  onAdd: (t: Track) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dlPct, setDlPct] = useState<number | null>(null);
  const [isDl, setIsDl] = useState<boolean>(() => !!getDownload(t.id));
  React.useEffect(() => {
    const sync = () => setIsDl(!!getDownload(t.id));
    sync();
    window.addEventListener("drifie:downloads", sync);
    return () => window.removeEventListener("drifie:downloads", sync);
  }, [t.id]);
  const startRef = React.useRef<{ x: number; y: number; disabled: boolean; maxDx: number } | null>(null);
  const swipedRef = React.useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    startRef.current = { x: e.clientX, y: e.clientY, disabled: false, maxDx: 0 };
    swipedRef.current = false;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = startRef.current;
    if (!s || s.disabled) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dy) > 64 && Math.abs(dy) > Math.abs(dx) * 1.6) {
      // Mostly-vertical travel: hand the gesture back to page scroll.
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

  const onPointerEnd = (e: React.PointerEvent) => {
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
      className="relative overflow-hidden border-b border-black/[0.08] dark:border-white/10 anim-rise-in"
      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
    >
      <div className="absolute inset-0 bg-brand text-white flex items-center pl-4 gap-1.5">
        <span className="text-xl leading-none font-bold">+</span>
        <span className="text-[13px] font-semibold">Add to queue</span>
      </div>
      <article
        style={{
          transform: `translateX(${offset}px)`,
          backgroundColor: "rgb(var(--spotify-bg))",
          touchAction: "pan-y",
        }}
        className={`relative grid grid-cols-[1fr_auto] gap-3 items-center px-2 py-2.5 cursor-pointer active:bg-black/[0.04] dark:active:bg-white/5 ${
          dragging ? "" : "transition-transform duration-200"
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={() => {
          if (swipedRef.current) {
            swipedRef.current = false;
            return;
          }
          const meta = getDownload(t.id);
          onPlay(meta ? downloadedTrack(meta) : t);
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="relative block w-12 h-12 rounded-[10px] overflow-hidden ring-1 ring-black/10 dark:ring-white/10 shrink-0 bg-black/5 dark:bg-white/10">
            <img
              src={t.thumbnail}
              alt=""
              className="absolute inset-0 block h-full w-full object-cover"
              loading="lazy"
            />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-medium text-ink-primary" title={t.title}>
              {t.title}
            </div>
            <div className="truncate text-sm text-ink-secondary" title={t.artist}>
              {t.artist}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/60 dark:hover:bg-white/10 active:scale-90 transition shrink-0"
            aria-label={
              dlPct != null
                ? `Downloading ${dlPct}%`
                : isDl
                  ? "Downloaded — available offline"
                  : "Download song for offline"
            }
            title={isDl ? "Downloaded" : "Download"}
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
              <span className="text-[9px] font-black text-brand tabular-nums">{dlPct}%</span>
            ) : isDl ? (
              <CheckIcon className="text-brand text-base" />
            ) : (
              <DownloadIcon className="text-ink-secondary text-lg" />
            )}
          </button>
          <span className="text-xs text-ink-secondary tabular-nums">
            {Math.floor((t.durationSec || 0) / 60)}:{((t.durationSec || 0) % 60).toString().padStart(2, "0")}
          </span>
        </div>
      </article>
    </div>
  );
}

export default function SearchPage() {
  const { search, searchResults, searchPlaylists, searchArtists, personalAdd, personalPlayList, history, searchedTerms } =
    useJamStore();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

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

  const recentlyPlayed = [...history]
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 10)
    .map((e) => e.track);
  const mostListened = [...history]
    .sort((a, b) => b.plays - a.plays || b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 10)
    .map((e) => e.track);

  const searching = q.trim().length > 0;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await search(q.trim());
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="pt-2">
      <h2 className="text-[32px] sm:text-4xl font-bold tracking-tight text-ink-primary mb-4">
        {searching ? "Search" : "Browse"}
      </h2>

      <form onSubmit={onSubmit} className="search-pill mb-5">
        <SearchIcon className="text-ink-secondary text-base shrink-0" />
        <input
          ref={inputRef}
          placeholder="Songs, artists, playlists"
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
        {loading && (
          <span
            className="inline-block w-4 h-4 rounded-full border-2 border-ink-secondary border-t-transparent animate-spin shrink-0"
            aria-label="Searching"
          />
        )}
      </form>

      {!searching ? (
        <>
          <TrackCards title="Recently Played" tracks={recentlyPlayed} onPlay={(t) => personalAdd(t, true)} />
          <TrackCards title="Most Listened" tracks={mostListened} onPlay={(t) => personalAdd(t, true)} />
          <TrackCards title="Custom Song" tracks={LOCAL_TRACKS} onPlay={(t) => personalAdd(t, true)} />

          <section className="mb-6 sm:mb-8">
            <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">Browse all</h3>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { title: "Podcasts", desc: "Listen to your favorite podcasts", grad: "from-[#7c3aed] to-[#a855f7]", icon: PodcastIcon, q: "punjabi podcast" },
                { title: "Charts", desc: "Top songs and albums", grad: "from-[#f97316] to-[#ef4444]", icon: ChartIcon, q: "top songs 2026" },
                { title: "New Releases", desc: "Latest music releases", grad: "from-[#22c55e] to-[#14b8a6]", icon: DiscIcon, q: "new punjabi songs 2026" },
                { title: "Concerts", desc: "Live events and concerts", grad: "from-[#3b82f6] to-[#8b5cf6]", icon: MicIcon, q: "live concert punjabi songs" },
                { title: "Mood", desc: "Music for every mood", grad: "from-[#ec4899] to-[#f43f5e]", icon: SmileIcon, q: "romantic hindi songs" },
                { title: "Genres", desc: "Explore by genre", grad: "from-[#06b6d4] to-[#3b82f6]", icon: MusicNoteIcon, q: "punjabi pop songs" },
              ].map((c, i) => {
                const Icon = c.icon;
                return (
                  <button
                    key={c.title}
                    onClick={() => setQ(c.q)}
                    style={{ animationDelay: `${i * 40}ms` }}
                    className={`relative overflow-hidden rounded-[16px] p-4 h-28 text-left bg-gradient-to-br ${c.grad} active:scale-95 transition anim-rise-in`}
                  >
                    <span className="block text-white text-lg font-bold">{c.title}</span>
                    <span className="block text-white/80 text-xs mt-1 pr-10">{c.desc}</span>
                    <span className="absolute -bottom-4 -right-3 text-white/25 -rotate-12">
                      <Icon className="text-[64px]" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {searchedTerms.length > 0 && (
            <section className="mb-6">
              <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-1">Frequently Searched</h3>
              <div>
                {searchedTerms.slice(0, 8).map((s) => (
                  <button
                    key={s.query}
                    onClick={() => setQ(s.query)}
                    className="w-full flex items-center gap-3 py-3 border-b border-black/[0.08] dark:border-white/10 text-left active:opacity-60 transition"
                  >
                    <SearchIcon className="text-ink-secondary text-base shrink-0" />
                    <span className="text-[17px] text-ink-primary truncate">{s.query}</span>
                    <span className="ml-auto text-sm text-ink-secondary shrink-0">{s.count}x</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {recentlyPlayed.length === 0 && mostListened.length === 0 && (
            <p className="text-sm text-ink-secondary">
              Play a few songs and your recently played songs will show up here.
            </p>
          )}
        </>
      ) : (
        <section>
          {searchArtists.length > 0 && (
            <div className="mb-6">
              <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">Artists</h3>
              <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
                {searchArtists.map((a, i) => (
                  <button
                    key={a.id}
                    onClick={() => nav(`/artist/${a.id}`)}
                    style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                    className="w-28 shrink-0 flex flex-col items-center text-center active:scale-95 transition anim-rise-in"
                  >
                    <img
                      src={a.thumbnail}
                      alt=""
                      className="w-24 h-24 rounded-full object-cover shadow-card ring-1 ring-black/10 dark:ring-white/10"
                      loading="lazy"
                    />
                    <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate w-full">{a.name}</span>
                    <span className="block text-xs text-ink-secondary">Artist</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {searchPlaylists.length > 0 && (
            <div className="mb-6">
              <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">Playlists</h3>
              <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
                {searchPlaylists.map((p) => (
                  <button
                    key={p.id}
                    className="w-36 shrink-0 text-left active:scale-95 transition"
                    onClick={async () => {
                      const tracks = await getJioSaavnPlaylistSongs(p.id);
                      if (tracks.length > 0) personalPlayList(tracks);
                    }}
                  >
                    <img
                      src={p.thumbnail}
                      alt=""
                      className="w-full aspect-square object-cover rounded-[14px] shadow-card ring-1 ring-black/10 dark:ring-white/10"
                      loading="lazy"
                    />
                    <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate">{p.title}</span>
                    {p.songCount && (
                      <span className="block text-[13px] text-ink-secondary">{p.songCount} songs</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-baseline gap-2 mb-1">
            <h3 className="text-[22px] font-bold tracking-tight text-ink-primary truncate">
              Results for &ldquo;{q.trim()}&rdquo;
            </h3>
            {!loading && searchResults.length > 0 && (
              <span className="text-sm text-ink-secondary shrink-0">{searchResults.length} songs</span>
            )}
          </div>
          <p className="text-xs text-ink-secondary mb-3">Swipe a song right to add it to queue. Tap to play.</p>

          {loading && searchResults.length === 0 ? (
            <p className="py-10 text-center text-ink-secondary text-sm">Searching&hellip;</p>
          ) : searchResults.length === 0 ? (
            <p className="py-10 text-center text-ink-secondary text-sm">
              No songs found. Try different keywords.
            </p>
          ) : (
            <div>
              {searchResults.map((t, i) => (
                <SongRow
                  key={t.id}
                  t={t}
                  index={i}
                  onPlay={(track) => personalAdd(track, true)}
                  onAdd={(track) => personalAdd(track, false)}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

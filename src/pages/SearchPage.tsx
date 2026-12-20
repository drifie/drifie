import React from "react";
import { useState } from "react";
import { useJamStore } from "../lib/store";
import type { Track } from "../lib/types";
import { useNavigate } from "react-router-dom";
import { getJioSaavnPlaylistSongs } from "../lib/jiosaavn";
import { LOCAL_TRACKS } from "../lib/localTracks";
import { useDock } from "../lib/dock";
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

// Song row with swipe-right to add to queue (no tap "+" button).
// Dragging right reveals a cobalt "+ Add to queue" underlay; releasing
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
      className="relative overflow-hidden anim-rise-in"
      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
    >
      <div className="absolute inset-0 bg-accent text-white flex items-center pl-1.5 gap-1.5">
        <span className="text-xl leading-none font-bold">+</span>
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
        <span className="thumb-36">
          <img
            src={t.thumbnail}
            alt=""
            className="absolute inset-0 block h-full w-full object-cover"
            loading="lazy"
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="row-title truncate" title={t.title}>
            {t.title}
          </div>
          <div className="row-sub truncate" title={t.artist}>
            {t.artist}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            className="btn-icon !p-1.5 w-8 h-8 shrink-0"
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
              <span className="text-[10px] font-semibold text-accent-text tabular-nums">{dlPct}%</span>
            ) : isDl ? (
              <CheckIcon className="text-accent-text text-base" />
            ) : (
              <DownloadIcon className="text-ink-tertiary text-[18px]" />
            )}
          </button>
          <span className="row-meta w-8 text-right">
            {Math.floor((t.durationSec || 0) / 60)}:{((t.durationSec || 0) % 60).toString().padStart(2, "0")}
          </span>
        </div>
        <span className="list-sep" aria-hidden="true" />
      </article>
    </div>
  );
}

export default function SearchPage() {
  const { search, searchResults, searchPlaylists, searchArtists, personalAdd, personalPlayList, history, searchedTerms, liked, personalQueue, removeSearchedTerm } =
    useJamStore();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  // Apple Music-style focused search (phones): tapping the field lifts
  // the SAME input to the top (so the iOS keyboard stays up), fades in a
  // full-screen layer with an X, a drifie | Library switch and recent
  // searches; the dock slides away. X / back reverses it.
  const [focused, setFocused] = React.useState(false);
  const [scope, setScope] = React.useState<"drifie" | "library">("drifie");
  const formRef = React.useRef<HTMLFormElement | null>(null);
  const formFromRef = React.useRef<DOMRect | null>(null);
  const isPhone = () => typeof window !== "undefined" && window.innerWidth < 768;
  const enterFocus = () => {
    if (focused || !isPhone()) return;
    formFromRef.current = formRef.current?.getBoundingClientRect() ?? null;
    setFocused(true);
  };
  const exitFocus = () => {
    if (!focused) return;
    formFromRef.current = formRef.current?.getBoundingClientRect() ?? null;
    inputRef.current?.blur();
    setQ("");
    setScope("drifie");
    setFocused(false);
  };
  React.useLayoutEffect(() => {
    const f = formRef.current;
    const from = formFromRef.current;
    formFromRef.current = null;
    if (!f || !from) return;
    const to = f.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const sx = from.width / to.width;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) return;
    f.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scaleX(${sx})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
    );
  }, [focused]);
  React.useEffect(() => {
    useDock.getState().setHidden(focused);
    if (focused) useDock.getState().setMin(false);
    return () => useDock.getState().setHidden(false);
  }, [focused]);
  // Android back button closes the focused search first.
  React.useEffect(() => {
    if (!focused) return;
    const onBack = (e: Event) => {
      e.preventDefault();
      exitFocus();
    };
    window.addEventListener("drifie:native-back", onBack);
    return () => window.removeEventListener("drifie:native-back", onBack);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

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

  // "Library" scope: your own songs (liked, history, queue) matching q.
  const libraryMatches = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return [] as Track[];
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const t of [...liked, ...history.map((h) => h.track), ...personalQueue, ...LOCAL_TRACKS]) {
      if (!t || seen.has(t.id)) continue;
      seen.add(t.id);
      if (`${t.title} ${t.artist}`.toLowerCase().includes(term)) out.push(t);
    }
    return out;
  }, [q, liked, history, personalQueue]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await search(q.trim());
    } finally {
      setLoading(false);
    }
  }

  const resultsSection = (
    <section>
      {searchArtists.length > 0 && (
        <div className="mb-6">
          <h3 className="title-22 mb-3">Artists</h3>
          <div className="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 no-scrollbar">
            {searchArtists.map((a, i) => (
              <button
                key={a.id}
                onClick={() => nav(`/artist/${a.id}`)}
                style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                className="w-28 shrink-0 flex flex-col items-center text-center press-opacity anim-rise-in"
              >
                <img
                  src={a.thumbnail}
                  alt=""
                  className="w-24 h-24 rounded-full object-cover bg-fill ring-1 ring-black/[0.05] dark:ring-white/[0.08]"
                  loading="lazy"
                />
                <span className="block mt-2 text-[14px] leading-[19px] font-semibold tracking-[-0.1px] text-ink-primary truncate w-full">{a.name}</span>
                <span className="block text-[12px] leading-[16px] text-ink-tertiary">Artist</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {searchPlaylists.length > 0 && (
        <div className="mb-6">
          <h3 className="title-22 mb-3">Playlists</h3>
          <div className="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 no-scrollbar">
            {searchPlaylists.map((p) => (
              <button
                key={p.id}
                className="w-36 shrink-0 text-left press-opacity"
                onClick={async () => {
                  const tracks = await getJioSaavnPlaylistSongs(p.id);
                  if (tracks.length > 0) personalPlayList(tracks);
                }}
              >
                <img
                  src={p.thumbnail}
                  alt=""
                  className="w-full aspect-square object-cover rounded-[10px] bg-fill ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
                  loading="lazy"
                />
                <span className="block mt-2 text-[14px] leading-[19px] font-semibold tracking-[-0.1px] text-ink-primary truncate">{p.title}</span>
                {p.songCount && (
                  <span className="block text-[13px] leading-[18px] text-ink-secondary">{p.songCount} songs</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex items-baseline gap-2 mb-1">
        <h3 className="title-22 truncate">
          Results for &ldquo;{q.trim()}&rdquo;
        </h3>
        {!loading && searchResults.length > 0 && (
          <span className="text-[13px] leading-[18px] text-ink-tertiary shrink-0">{searchResults.length} songs</span>
        )}
      </div>
      <p className="text-[13px] leading-[18px] text-ink-secondary mb-2">
        Swipe a song right to add it to queue. Tap to play.
      </p>

      {loading && searchResults.length === 0 ? (
        <p className="py-10 text-center text-ink-secondary text-[15px]">Searching&hellip;</p>
      ) : searchResults.length === 0 ? (
        <div className="empty-wrap">
          <div className="empty-icon">
            <SearchIcon className="text-[26px]" />
          </div>
          <p className="empty-title">No songs found</p>
          <p className="empty-msg">Try different keywords.</p>
        </div>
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
  );

  return (
    <div>
      <h2 className="large-title">
        {searching ? "Search" : "Browse"}
      </h2>

      {/* keeps the page from jumping while the field is lifted */}
      {focused && <div className="h-10 mb-5" aria-hidden="true" />}
      <form
        ref={formRef}
        onSubmit={onSubmit}
        className={`search-pill ${
          focused
            ? "fixed z-50 left-4 right-[68px] top-[calc(env(safe-area-inset-top)+10px)] !h-11 !max-w-none !w-auto !bg-surface shadow-[0_6px_11px_rgba(40,36,30,0.08)]"
            : "mb-5"
        }`}
      >
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <input
          ref={inputRef}
          placeholder="Songs, artists, playlists"
          value={q}
          onFocus={enterFocus}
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

      {focused && (
        <SearchOverlay
          q={q}
          setQ={setQ}
          scope={scope}
          setScope={setScope}
          onClose={exitFocus}
          searchedTerms={searchedTerms}
          libraryMatches={libraryMatches}
          onPlay={(t) => personalAdd(t, true)}
          onAdd={(t) => personalAdd(t, false)}
          onRemove={removeSearchedTerm}
          results={resultsSection}
        />
      )}

      {!searching || focused ? (
        <>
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
                    onClick={() => setQ(c.q)}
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
              <h3 className="title-22 mb-1">Frequently Searched</h3>
              <div>
                {searchedTerms.slice(0, 8).map((s) => (
                  <button
                    key={s.query}
                    onClick={() => setQ(s.query)}
                    className="relative w-full flex items-center gap-3 min-h-[56px] py-3 press text-left"
                  >
                    <SearchIcon className="text-ink-tertiary text-[18px] shrink-0" />
                    <span className="text-[16px] leading-[21px] tracking-[-0.2px] text-ink-primary truncate">{s.query}</span>
                    <span className="row-meta ml-auto shrink-0">{s.count}x</span>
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
        </>
      ) : (
        resultsSection
      )}
    </div>
  );
}


// Full-screen focused search (phones). The search field itself lives in
// SearchPage (lifted to the top); this draws everything around it.
function SearchOverlay({
  q,
  setQ,
  scope,
  setScope,
  onClose,
  searchedTerms,
  libraryMatches,
  onPlay,
  onAdd,
  onRemove,
  results,
}: {
  q: string;
  setQ: (v: string) => void;
  scope: "drifie" | "library";
  setScope: (v: "drifie" | "library") => void;
  onClose: () => void;
  searchedTerms: { query: string; count: number; lastAt: number }[];
  libraryMatches: Track[];
  onPlay: (t: Track) => void;
  onAdd: (t: Track) => void;
  onRemove: (query: string) => void;
  results: React.ReactNode;
}) {
  const recent = [...searchedTerms].sort((a, b) => b.lastAt - a.lastAt).slice(0, 12);
  const typing = q.trim().length > 0;
  return (
    <>
      <div
        className="md:hidden fixed inset-0 z-40 bg-canvas overflow-y-auto no-scrollbar anim-fade-in"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 64px)", paddingBottom: "calc(env(safe-area-inset-bottom) + 110px)" }}
      >
        {/* drifie | Library switch (PCRemote SegmentedPill) */}
        <div className="px-4 anim-search-in">
          <div className="seg-pill lg flex w-full" role="tablist" aria-label="Search scope">
            {(["drifie", "library"] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                role="tab"
                aria-selected={scope === sc}
                data-on={scope === sc}
                onClick={() => setScope(sc)}
                className="seg-item flex-1"
              >
                {sc === "drifie" ? "drifie" : "Library"}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 mt-4 anim-search-in" style={{ animationDelay: "60ms" }}>
          {!typing ? (
            recent.length === 0 ? (
              <div className="empty-wrap" style={{ paddingTop: "16vh" }}>
                <div className="empty-icon">
                  <SearchIcon className="text-[26px]" />
                </div>
                <p className="empty-title">No Recent Searches</p>
                <p className="empty-msg">Your recent searches will appear here</p>
              </div>
            ) : (
              <>
                <h3 className="section-caption !pt-0">Recently Searched</h3>
                {recent.map((r) => (
                  <div
                    key={r.query}
                    className="relative flex items-center anim-fade-in"
                  >
                    <button
                      type="button"
                      onClick={() => setQ(r.query)}
                      className="flex-1 min-w-0 flex items-center gap-3 min-h-[56px] py-3 pr-2 press text-left"
                    >
                      <SearchIcon className="text-ink-tertiary text-[18px] shrink-0" />
                      <span className="row-title truncate">{r.query}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove "${r.query}" from recent searches`}
                      onClick={() => onRemove(r.query)}
                      className="btn-icon w-9 h-9 shrink-0 text-ink-tertiary"
                    >
                      <XIcon className="text-[15px]" />
                    </button>
                    <span className="list-sep" aria-hidden="true" />
                  </div>
                ))}
              </>
            )
          ) : scope === "drifie" ? (
            results
          ) : libraryMatches.length === 0 ? (
            <div className="empty-wrap">
              <div className="empty-icon">
                <SearchIcon className="text-[26px]" />
              </div>
              <p className="empty-title">No matches in Library</p>
              <p className="empty-msg">No songs in your Library match &ldquo;{q.trim()}&rdquo;.</p>
            </div>
          ) : (
            <div>
              {libraryMatches.map((t, i) => (
                <SongRow key={t.id} t={t} index={i} onPlay={onPlay} onAdd={onAdd} />
              ))}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="md:hidden btn-circle lg w-11 h-11 fixed z-50 right-4 top-[calc(env(safe-area-inset-top)+10px)] text-ink-primary anim-search-x"
      >
        <XIcon className="text-[18px]" />
      </button>
    </>
  );
}

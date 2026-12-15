import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useJamStore } from "../lib/store";
import {
  getJioSaavnArtist,
  getJioSaavnArtistSongs,
  getJioSaavnArtistAlbums,
  getJioSaavnAlbumSongs,
  type SaavnAlbum,
} from "../lib/jiosaavn";
import type { Track } from "../lib/types";
import { SongRow } from "./SearchPage";
import { PlayIcon, ShuffleIcon, ChevronLeftIcon } from "../components/icons";

interface ArtistInfo {
  name: string;
  thumbnail: string;
  followers?: string;
  verified?: boolean;
  bio?: string;
}

export default function ArtistPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const personalAdd = useJamStore((s) => s.personalAdd);
  const personalPlayList = useJamStore((s) => s.personalPlayList);
  const shuffle = useJamStore((s) => s.shuffle);
  const toggleShuffle = useJamStore((s) => s.toggleShuffle);
  const history = useJamStore((s) => s.history);

  const [artist, setArtist] = React.useState<ArtistInfo | null>(null);
  const [songs, setSongs] = React.useState<Track[]>([]);
  const [albums, setAlbums] = React.useState<SaavnAlbum[]>([]);
  const [page, setPage] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(true);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [albumPlays, setAlbumPlays] = React.useState<Record<string, number>>({});
  const albumsRef = React.useRef<HTMLElement | null>(null);
  const albumSongsCache = React.useRef(new Map<string, Track[]>());

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSongs([]);
    setAlbums([]);
    setPage(0);
    setHasMore(true);
    void (async () => {
      const [det, songs0, albums0] = await Promise.all([
        getJioSaavnArtist(id),
        getJioSaavnArtistSongs(id, 0, 50),
        getJioSaavnArtistAlbums(id),
      ]);
      if (cancelled) return;
      setArtist(det);
      setSongs(songs0);
      setAlbums(albums0);
      setHasMore(songs0.length > 0);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const more = await getJioSaavnArtistSongs(id, page + 1, 50);
      if (more.length === 0) {
        setHasMore(false);
      } else {
        setSongs((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          return [...prev, ...more.filter((t) => !seen.has(t.id))];
        });
        setPage((p) => p + 1);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  // Overall play counts per album, matched against the user's own
  // listen history (by Saavn id, falling back to normalized title so
  // YouTube-sourced plays count too). Album song lists are cached.
  React.useEffect(() => {
    if (albums.length === 0) return;
    let cancelled = false;
    void (async () => {
      const norm = (s: string) =>
        s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
      const byId = new Map<string, number>();
      const byTitle = new Map<string, number>();
      for (const h of history) {
        byId.set(h.track.id, (byId.get(h.track.id) ?? 0) + h.plays);
        const k = norm(h.track.title);
        byTitle.set(k, (byTitle.get(k) ?? 0) + h.plays);
      }
      const lists = await Promise.all(
        albums.slice(0, 24).map(async (a) => {
          let tracks = albumSongsCache.current.get(a.id);
          if (!tracks) {
            tracks = await getJioSaavnAlbumSongs(a.id);
            albumSongsCache.current.set(a.id, tracks);
          }
          return { id: a.id, tracks };
        }),
      );
      if (cancelled) return;
      const counts: Record<string, number> = {};
      for (const { id, tracks } of lists) {
        let total = 0;
        for (const t of tracks) {
          total += byId.get(t.id) ?? byTitle.get(norm(t.title)) ?? 0;
        }
        counts[id] = total;
      }
      setAlbumPlays(counts);
    })();
    return () => {
      cancelled = true;
    };
  }, [albums, history]);

  const overallPlays = React.useMemo(
    () => Object.values(albumPlays).reduce((a, b) => a + b, 0),
    [albumPlays],
  );

  const playAll = (shufflePlay = false) => {
    if (songs.length === 0) return;
    if (shufflePlay && !shuffle) toggleShuffle();
    personalPlayList(songs);
  };

  return (
    <div className="pt-2">
      <button
        className="glass-chip w-9 h-9 rounded-full flex items-center justify-center text-ink-primary active:scale-95 transition mb-4"
        onClick={() => nav(-1)}
        aria-label="Go back"
      >
        <ChevronLeftIcon className="text-base" />
      </button>

      {loading && !artist ? (
        <p className="py-16 text-center text-ink-secondary text-sm">Loading artist…</p>
      ) : !artist ? (
        <p className="py-16 text-center text-ink-secondary text-sm">
          Artist not found. Search again from the Search tab.
        </p>
      ) : (
        <>
          <div className="flex flex-col items-center text-center anim-rise-in">
            <img
              src={artist.thumbnail}
              alt=""
              className="w-40 h-40 rounded-full object-cover shadow-popover ring-1 ring-black/10 dark:ring-white/15"
            />
            <h1 className="text-[32px] sm:text-4xl font-bold tracking-tight text-ink-primary mt-4">
              {artist.name}
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              {artist.verified ? "✓ Verified Artist" : "Artist"}
              {artist.followers ? ` • ${artist.followers}` : ""}
            </p>
            {artist.bio && (
              <p className="text-sm text-ink-secondary mt-2 max-w-md line-clamp-3">{artist.bio}</p>
            )}
            <div className="flex items-center gap-2.5 mt-5">
              <button
                onClick={() => playAll(false)}
                disabled={songs.length === 0}
                className="btn-pill-brand px-6 h-11 text-sm inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <PlayIcon className="text-base ml-0.5" /> Play All
              </button>
              <button
                onClick={() => playAll(true)}
                disabled={songs.length === 0}
                className={`glass-chip h-11 px-5 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 active:scale-95 transition disabled:opacity-50 ${
                  shuffle ? "!text-brand" : "text-ink-primary"
                }`}
              >
                <ShuffleIcon className="text-base" /> Shuffle
              </button>
              {albums.length > 0 && (
                <button
                  onClick={() =>
                    albumsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                  className="glass-chip h-11 px-5 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 active:scale-95 transition text-ink-primary"
                >
                  Albums
                  {overallPlays > 0 && (
                    <span className="text-xs font-medium text-ink-secondary">
                      • {overallPlays} plays
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          <section className="mt-8">
            <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">
              Top Songs
              {songs.length > 0 && (
                <span className="text-sm font-medium text-ink-secondary ml-2">{songs.length} songs</span>
              )}
            </h3>
            {songs.length === 0 ? (
              <p className="text-sm text-ink-secondary py-6">No songs found for this artist right now.</p>
            ) : (
              <>
                <div>
                  {songs.map((t, i) => (
                    <SongRow
                      key={`${t.id}-${i}`}
                      t={t}
                      index={i}
                      onPlay={(track) => personalAdd(track, true)}
                      onAdd={(track) => personalAdd(track, false)}
                    />
                  ))}
                </div>
                {hasMore && (
                  <div className="flex justify-center mt-4">
                    <button
                      onClick={loadMore}
                      disabled={loadingMore}
                      className="glass-chip h-10 px-6 rounded-full text-sm font-semibold text-ink-primary active:scale-95 transition disabled:opacity-50"
                    >
                      {loadingMore ? "Loading…" : "Load more songs"}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {albums.length > 0 && (
            <section ref={albumsRef} className="mt-8 scroll-mt-4">
              <h3 className="text-[22px] font-bold tracking-tight text-ink-primary mb-3">
                Albums
                {overallPlays > 0 && (
                  <span className="text-sm font-medium text-ink-secondary ml-2">
                    {overallPlays} plays overall
                  </span>
                )}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {albums.map((a, i) => (
                  <button
                    key={a.id}
                    style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                    className="text-left active:scale-95 transition anim-rise-in"
                    onClick={() => nav(`/album/${a.id}`, { state: { album: a } })}
                  >
                    <img
                      src={a.thumbnail}
                      alt=""
                      className="w-full aspect-square object-cover rounded-[14px] shadow-card ring-1 ring-black/10 dark:ring-white/10"
                      loading="lazy"
                    />
                    <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate">{a.name}</span>
                    <span className="block text-[13px] text-ink-secondary truncate">
                      {[
                        a.year,
                        a.songCount ? `${a.songCount} songs` : null,
                        albumPlays[a.id]
                          ? `▶ ${albumPlays[a.id]} play${albumPlays[a.id] === 1 ? "" : "s"}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

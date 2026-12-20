import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useJamStore } from "../lib/store";
import {
  getJioSaavnAlbum,
  getJioSaavnAlbumSongs,
  type SaavnAlbum,
} from "../lib/jiosaavn";
import type { Track } from "../lib/types";
import { SongRow } from "./SearchPage";
import { PlayIcon, ShuffleIcon, ChevronLeftIcon } from "../components/icons";

export default function AlbumPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const passed = (location.state as { album?: SaavnAlbum } | null)?.album;
  const personalAdd = useJamStore((s) => s.personalAdd);
  const personalPlayList = useJamStore((s) => s.personalPlayList);
  const shuffle = useJamStore((s) => s.shuffle);
  const toggleShuffle = useJamStore((s) => s.toggleShuffle);
  const history = useJamStore((s) => s.history);

  const [album, setAlbum] = React.useState<SaavnAlbum | null>(passed ?? null);
  const [songs, setSongs] = React.useState<Track[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSongs([]);
    void (async () => {
      const [meta, tracks] = await Promise.all([
        passed ? Promise.resolve(passed) : getJioSaavnAlbum(id),
        getJioSaavnAlbumSongs(id),
      ]);
      if (cancelled) return;
      setAlbum(meta);
      setSongs(tracks);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const plays = React.useMemo(() => {
    const norm = (s: string) =>
      s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    const byId = new Map<string, number>();
    const byTitle = new Map<string, number>();
    for (const h of history) {
      byId.set(h.track.id, (byId.get(h.track.id) ?? 0) + h.plays);
      const k = norm(h.track.title);
      byTitle.set(k, (byTitle.get(k) ?? 0) + h.plays);
    }
    return songs.reduce(
      (sum, t) => sum + (byId.get(t.id) ?? byTitle.get(norm(t.title)) ?? 0),
      0,
    );
  }, [songs, history]);

  const playAll = (shufflePlay = false) => {
    if (songs.length === 0) return;
    if (shufflePlay && !shuffle) toggleShuffle();
    personalPlayList(songs);
  };

  return (
    <div className="pt-2">
      <button
        className="lg lg-btn w-9 h-9 rounded-full flex items-center justify-center text-ink-primary mb-4"
        onClick={() => nav(-1)}
        aria-label="Go back"
      >
        <ChevronLeftIcon className="text-base" />
      </button>

      {loading && songs.length === 0 ? (
        <p className="py-16 text-center text-ink-secondary text-sm">Loading album…</p>
      ) : (
        <>
          <div className="flex flex-col items-center text-center anim-rise-in">
            {(album?.thumbnail || songs[0]?.thumbnail) && (
              <img
                src={album?.thumbnail || songs[0]?.thumbnail}
                alt=""
                className="w-44 h-44 rounded-[10px] object-cover shadow-[0_10px_30px_rgba(0,0,0,0.15)] ring-[0.5px] ring-black/10 dark:ring-white/15"
              />
            )}
            <h1 className="text-[28px] sm:text-4xl font-bold tracking-tight text-ink-primary mt-4">
              {album?.name ?? "Album"}
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              {[
                album?.year,
                songs.length > 0 ? `${songs.length} songs` : null,
                plays > 0 ? `${plays} plays overall` : null,
              ]
                .filter(Boolean)
                .join(" • ") || "Album"}
            </p>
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
                className={`lg lg-btn h-11 px-5 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 active:opacity-60 transition disabled:opacity-50 ${
                  shuffle ? "!text-brand" : "text-ink-primary"
                }`}
              >
                <ShuffleIcon className="text-base" /> Shuffle
              </button>
            </div>
          </div>

          <section className="mt-8">
            {songs.length === 0 ? (
              <p className="text-sm text-ink-secondary py-6">
                No songs found in this album right now.
              </p>
            ) : (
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
            )}
          </section>
        </>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DetailHero } from "../components/DetailHero";
import { Icon } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { EmptyState, SectionHeader, SkeletonRows } from "../components/ui";
import { cached } from "../core/cache";
import { getAlbum } from "../core/jiosaavn";
import type { AlbumDetails } from "../core/types";
import { useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";

export function AlbumPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [album, setAlbum] = useState<AlbumDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const runRef = useRef(0);
  const queue = useMusicStore((s) => s.queue);
  const index = useMusicStore((s) => s.index);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const now = queue[index] ?? null;

  const load = useCallback(() => {
    const run = ++runRef.current;
    setLoading(true);
    setFailed(false);
    cached("album:" + id, () => getAlbum(id))
      .then((res) => {
        if (runRef.current !== run) return;
        if (res) setAlbum(res);
        else {
          setAlbum(null);
          setFailed(true);
        }
      })
      .catch(() => {
        if (runRef.current === run) {
          setAlbum(null);
          setFailed(true);
        }
      })
      .finally(() => {
        if (runRef.current === run) setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    setAlbum(null);
    load();
  }, [load]);

  const songs = album?.songs ?? [];

  if (loading && !album) {
    return (
      <div className="page">
        <section className="detail-hero glass glass--thick">
          <div className="detail-hero__art-wrap"><div className="sk sk--hero" /></div>
          <div className="detail-hero__body">
            <div className="sk sk--line" style={{ width: 70 }} />
            <div className="sk sk--line sk--big" style={{ width: "60%" }} />
            <div className="sk sk--line" style={{ width: "30%" }} />
          </div>
        </section>
        <div style={{ marginTop: 28 }}><SkeletonRows count={6} /></div>
      </div>
    );
  }

  if (failed || !album) {
    return (
      <div className="page">
        <EmptyState
          icon="disc"
          title="Couldn't load this album"
          text="The catalog source didn't answer. Give it another try."
          action={
            <div className="head-actions">
              <button type="button" className="btn btn--accent btn--sm" onClick={load}>
                <Icon name="sync" size={15} />
                <span>Retry</span>
              </button>
              <button type="button" className="btn btn--glass btn--sm" onClick={() => navigate(-1)}>
                <span>Go back</span>
              </button>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className="page">
      <DetailHero
        kind="Album"
        image={album.thumbnail}
        title={album.name}
        subtitle={album.artist}
        onBack={() => navigate(-1)}
        onPlay={songs.length ? () => playOrQueue(songs, 0, { label: album.name }) : undefined}
        onShuffle={
          songs.length > 1
            ? () => playOrQueue(songs, Math.floor(Math.random() * songs.length), { shuffle: true, label: album.name })
            : undefined
        }
        meta={
          <>
            {album.year && (
              <span className="meta-chip">
                <Icon name="clock" size={14} />
                {album.year}
              </span>
            )}
            <span className="meta-chip">
              <Icon name="music" size={14} />
              {album.songCount} {album.songCount === 1 ? "song" : "songs"}
            </span>
          </>
        }
      />

      <section>
        <SectionHeader title="Track list" subtitle={album.songCount + " songs · plays in order unless shuffled"} />
        {songs.length === 0 ? (
          <EmptyState icon="music" title="No playable tracks in this album" text="The source returned the album without streamable songs." />
        ) : (
          <div className="track-list">
            {songs.map((t, i) => (
              <TrackRow
                key={t.source + t.id + ":" + i}
                track={t}
                active={!!now && now.source === t.source && now.id === t.id}
                playing={isPlaying}
                onPlay={() => playOrQueue(songs, i, { label: album.name })}
                secondary={String(i + 1).padStart(2, "0") + " · " + t.artist}
                showSource
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

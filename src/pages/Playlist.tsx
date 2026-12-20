import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DetailHero } from "../components/DetailHero";
import { Icon } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { EmptyState, SectionHeader, SkeletonRows } from "../components/ui";
import { cached } from "../core/cache";
import { getPlaylist } from "../core/jiosaavn";
import type { PlaylistDetails } from "../core/types";
import { useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";

export function PlaylistPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [playlist, setPlaylist] = useState<PlaylistDetails | null>(null);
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
    cached("playlist:" + id, () => getPlaylist(id))
      .then((res) => {
        if (runRef.current !== run) return;
        if (res) setPlaylist(res);
        else {
          setPlaylist(null);
          setFailed(true);
        }
      })
      .catch(() => {
        if (runRef.current === run) {
          setPlaylist(null);
          setFailed(true);
        }
      })
      .finally(() => {
        if (runRef.current === run) setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    setPlaylist(null);
    load();
  }, [load]);

  const songs = playlist?.songs ?? [];

  if (loading && !playlist) {
    return (
      <div className="page">
        <section className="detail-hero glass glass--thick">
          <div className="detail-hero__art-wrap"><div className="sk sk--hero" /></div>
          <div className="detail-hero__body">
            <div className="sk sk--line" style={{ width: 80 }} />
            <div className="sk sk--line sk--big" style={{ width: "58%" }} />
            <div className="sk sk--line" style={{ width: "36%" }} />
          </div>
        </section>
        <div style={{ marginTop: 28 }}><SkeletonRows count={6} /></div>
      </div>
    );
  }

  if (failed || !playlist) {
    return (
      <div className="page">
        <EmptyState
          icon="queue"
          title="Couldn't load this playlist"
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
        kind="Playlist"
        image={playlist.thumbnail}
        title={playlist.name}
        subtitle={playlist.description}
        onBack={() => navigate(-1)}
        onPlay={songs.length ? () => playOrQueue(songs, 0, { label: playlist.name }) : undefined}
        onShuffle={
          songs.length > 1
            ? () => playOrQueue(songs, Math.floor(Math.random() * songs.length), { shuffle: true, label: playlist.name })
            : undefined
        }
        meta={
          songs.length > 0 ? (
            <span className="meta-chip">
              <Icon name="queue" size={14} />
              {songs.length} {songs.length === 1 ? "song" : "songs"}
            </span>
          ) : undefined
        }
      />

      <section>
        <SectionHeader title="Songs" subtitle={songs.length + " tracks in this playlist"} />
        {songs.length === 0 ? (
          <EmptyState icon="music" title="This playlist looks empty" text="The source returned no streamable songs for it." />
        ) : (
          <div className="track-list">
            {songs.map((t, i) => (
              <TrackRow
                key={t.source + t.id + ":" + i}
                track={t}
                active={!!now && now.source === t.source && now.id === t.id}
                playing={isPlaying}
                onPlay={() => playOrQueue(songs, i, { label: playlist.name })}
                secondary={t.artist + (t.album ? " · " + t.album : "")}
                showSource
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

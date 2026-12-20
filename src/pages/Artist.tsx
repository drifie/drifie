import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArtCard, HScroll } from "../components/Cards";
import { DetailHero } from "../components/DetailHero";
import { Icon } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { EmptyState, SectionHeader, SkeletonRows } from "../components/ui";
import { cached } from "../core/cache";
import { compactNumber } from "../core/format";
import { getArtist } from "../core/jiosaavn";
import type { ArtistProfile } from "../core/types";
import { useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";
import { useJamStore } from "../store/jam";

export function ArtistPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ArtistProfile | null>(null);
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
    cached("artist:" + id, () => getArtist(id))
      .then((res) => {
        if (runRef.current !== run) return;
        if (res) setProfile(res);
        else {
          setProfile(null);
          setFailed(true);
        }
      })
      .catch(() => {
        if (runRef.current === run) {
          setProfile(null);
          setFailed(true);
        }
      })
      .finally(() => {
        if (runRef.current === run) setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    setProfile(null);
    load();
  }, [load]);

  const songs = profile?.songs ?? [];
  const albums = profile?.albums ?? [];
  const similar = profile?.similar ?? [];

  const playAll = () => playOrQueue(songs, 0, { label: profile?.name ?? "Artist" });
  const shuffleAll = () => {
    if (!songs.length) return;
    playOrQueue(songs, Math.floor(Math.random() * songs.length), { shuffle: true, label: profile?.name ?? "Artist" });
  };
  const queueAll = () => {
    if (!songs.length) return;
    if (useJamStore.getState().room) void useJamStore.getState().addTracks(songs.slice(0, 10));
    else useMusicStore.getState().addToQueue(songs);
  };

  if (loading && !profile) {
    return (
      <div className="page">
        <section className="detail-hero glass glass--thick detail-hero--round">
          <div className="detail-hero__art-wrap"><div className="sk sk--hero sk--round" /></div>
          <div className="detail-hero__body">
            <div className="sk sk--line" style={{ width: 90 }} />
            <div className="sk sk--line sk--big" style={{ width: "55%" }} />
            <div className="sk sk--line" style={{ width: "35%" }} />
          </div>
        </section>
        <div style={{ marginTop: 28 }}><SkeletonRows count={6} /></div>
      </div>
    );
  }

  if (failed || !profile) {
    return (
      <div className="page">
        <EmptyState
          icon="user"
          title="Couldn't load this artist"
          text="The catalog source didn't answer. Check your connection and try again."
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
        kind="Artist"
        image={profile.thumbnail}
        title={profile.name}
        round
        onBack={() => navigate(-1)}
        onPlay={songs.length ? playAll : undefined}
        onShuffle={songs.length > 1 ? shuffleAll : undefined}
        meta={
          <>
            {profile.verified && (
              <span className="verified-badge">
                <Icon name="check" size={13} />
                Verified
              </span>
            )}
            {profile.followers && (
              <span className="meta-chip">
                <Icon name="user" size={14} />
                {compactNumber(Number(profile.followers))} fans
              </span>
            )}
            {songs.length > 0 && (
              <span className="meta-chip">
                <Icon name="music" size={14} />
                {songs.length} songs
              </span>
            )}
          </>
        }
      >
        {profile.bio && <p className="detail-hero__bio">{profile.bio}</p>}
        {songs.length > 0 && (
          <div className="detail-hero__extra">
            <button type="button" className="btn btn--ghost btn--sm" onClick={queueAll}>
              <Icon name="plus" size={15} />
              <span>Add songs to queue</span>
            </button>
          </div>
        )}
      </DetailHero>

      {songs.length > 0 && (
        <section>
          <SectionHeader title="Popular songs" subtitle={"By " + profile.name} />
          <div className="track-list">
            {songs.map((t, i) => (
              <TrackRow
                key={t.source + t.id}
                track={t}
                active={!!now && now.source === t.source && now.id === t.id}
                playing={isPlaying}
                onPlay={() => playOrQueue(songs, i, { label: profile.name })}
                secondary={t.artist + (t.album ? " · " + t.album : "")}
              />
            ))}
          </div>
        </section>
      )}

      {albums.length > 0 && (
        <section>
          <SectionHeader title="Albums" subtitle="Top releases" />
          <HScroll>
            {albums.map((a) => (
              <ArtCard
                key={a.id}
                image={a.thumbnail}
                title={a.name}
                subtitle={[a.year, a.songCount ? a.songCount + " songs" : ""].filter(Boolean).join(" · ") || "Album"}
                onOpen={() => navigate("/album/" + a.id)}
              />
            ))}
          </HScroll>
        </section>
      )}

      {similar.length > 0 && (
        <section>
          <SectionHeader title="Fans also like" subtitle="Similar voices" />
          <HScroll>
            {similar.map((a) => (
              <ArtCard key={a.id} image={a.thumbnail} title={a.name} subtitle="Artist" round onOpen={() => navigate("/artist/" + a.id)} />
            ))}
          </HScroll>
        </section>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArtCard, HScroll } from "../components/Cards";
import { BrandGlyph, BrandVinyl } from "../components/Vinyl";
import { Icon, type IconName } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { Artwork, EmptyState, PageHeader, SectionHeader, SkeletonCards, Spinner } from "../components/ui";
import { cached } from "../core/cache";
import { seedTracks } from "../core/api";
import { formatTime } from "../core/storage";
import { historyTracks, useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";
import { useJamStore } from "../store/jam";
import { LOCAL_TRACKS } from "../core/local";
import type { Track } from "../core/types";

interface Mix {
  key: string;
  title: string;
  sub: string;
  query: string;
  hue: string;
  tracks: Track[];
}

const MIX_DEFS = [
  { key: "bollywood", title: "Bollywood glow", sub: "Big Hindi melodies", query: "arijit singh hits", hue: "rose" },
  { key: "punjabi", title: "Punjabi heat", sub: "Dhol, swagger, repeat", query: "punjabi hits", hue: "amber" },
  { key: "chill", title: "Neon chill", sub: "Low-key late-night flow", query: "chill english songs", hue: "violet" },
];

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Late night";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 21) return "Good evening";
  return "Late night";
}

function dateLine(): string {
  try {
    return new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  } catch {
    return "";
  }
}

export function HomePage() {
  const navigate = useNavigate();
  const profile = useMusicStore((s) => s.profile);
  const history = useMusicStore((s) => s.history);
  const liked = useMusicStore((s) => s.liked);
  const downloads = useMusicStore((s) => s.downloads);
  const queue = useMusicStore((s) => s.queue);
  const index = useMusicStore((s) => s.index);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const isBuffering = useMusicStore((s) => s.isBuffering);
  const positionMs = useMusicStore((s) => s.positionMs);
  const durationMs = useMusicStore((s) => s.durationMs);
  const jamMode = useMusicStore((s) => s.jamMode);
  const jamRoomId = useMusicStore((s) => s.jamRoomId);
  const [mixes, setMixes] = useState<Mix[] | null>(null);

  const featured = LOCAL_TRACKS[0];
  const now = queue[index] ?? null;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await Promise.all(
        MIX_DEFS.map(async (def) => {
          const tracks = await cached("home:mix:" + def.key, () => seedTracks(def.query, 10)).catch(() => [] as Track[]);
          return { ...def, tracks };
        }),
      );
      if (!cancelled) setMixes(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const recent = useMemo(() => history.slice(0, 8), [history]);
  const top = useMemo(() => [...history].sort((a, b) => b.plays - a.plays).slice(0, 5), [history]);
  const topTracks = useMemo(() => top.map((t) => t.track), [top]);
  const likedCount = Object.keys(liked).length;

  const quick: Array<{ label: string; sub: string; icon: IconName; to: string; tone: string }> = [
    { label: "Liked Songs", sub: likedCount + (likedCount === 1 ? " track" : " tracks"), icon: "heart", to: "/library?tab=liked", tone: "rose" },
    { label: "Recently played", sub: history.length + (history.length === 1 ? " track" : " tracks"), icon: "clock", to: "/library?tab=recent", tone: "violet" },
    { label: "Offline", sub: downloads.length + (downloads.length === 1 ? " download" : " downloads"), icon: "download", to: "/library?tab=downloads", tone: "cyan" },
    { label: "Jam room", sub: jamRoomId ? "Room " + jamRoomId : "Listen together", icon: "jam", to: jamRoomId ? "/jam/" + jamRoomId : "/jam", tone: "amber" },
  ];

  const transport = () => {
    if (jamMode === "listener") return;
    const st = useMusicStore.getState();
    if (jamMode === "host") {
      if (st.isPlaying) void useJamStore.getState().hostPause();
      else void useJamStore.getState().hostPlay();
    } else {
      st.togglePlay();
    }
  };

  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow={dateLine()}
        title={greeting() + ", " + profile.name}
        subtitle="Your glass cockpit for everything that sounds good."
      />

      {now && (
        <section className="continue glass glass--thick glass-spot" aria-label="Continue listening">
          <button type="button" className="continue__art" onClick={() => useMusicStore.getState().setPlayerOpen(true)} aria-label="Open player">
            <Artwork src={now.thumbnail} alt="" eager />
          </button>
          <div className="continue__body">
            <div className="eyebrow">{jamMode !== "none" ? "Live in jam " + (jamRoomId ?? "") : "Continue listening"}</div>
            <button type="button" className="continue__title" onClick={() => useMusicStore.getState().setPlayerOpen(true)}>
              {now.title}
            </button>
            <div className="continue__sub">{now.artist}</div>
            <div className="continue__progress" aria-hidden="true">
              <span style={{ width: pct + "%" }} />
            </div>
            <div className="continue__times">
              <span>{formatTime(positionMs)}</span>
              <span>{durationMs > 0 ? formatTime(durationMs) : formatTime((now.durationSec || 0) * 1000)}</span>
            </div>
          </div>
          <button
            type="button"
            className="continue__play glass glass--accent glass-spot"
            onClick={transport}
            disabled={jamMode === "listener"}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isBuffering && !isPlaying ? <Spinner size={22} /> : <Icon name={isPlaying ? "pause" : "play"} size={26} />}
          </button>
        </section>
      )}

      <section className="hero glass glass--thick glass-spot" aria-label="Featured">
        <div className="hero__text">
          <div className="eyebrow">Bundled offline gem</div>
          <h2 className="hero__title">{featured.title}</h2>
          <p className="hero__artist">{featured.artist}</p>
          <p className="hero__desc">
            Ships inside drifie with timed Gurmukhi lyrics. No signal, no problem — press play anywhere.
          </p>
          <div className="hero__actions">
            <button type="button" className="btn btn--accent" onClick={() => playOrQueue([featured], 0, { label: "Offline" })}>
              <Icon name="play" size={18} />
              <span>Play now</span>
            </button>
            <button
              type="button"
              className="btn btn--glass"
              onClick={() => {
                if (useJamStore.getState().room) void useJamStore.getState().addTrack(featured);
                else useMusicStore.getState().addToQueue([featured]);
              }}
            >
              <Icon name="plus" size={18} />
              <span>Add to queue</span>
            </button>
          </div>
          <div className="hero__meta">
            <span className="src-badge src-badge--local">Offline MP3</span>
            <span className="src-badge src-badge--ghost">Lyrics included</span>
          </div>
        </div>
        <div className="hero__art">
          <BrandVinyl size={196} spinning />
          <span className="hero__glyph" aria-hidden="true">
            <BrandGlyph size={20} />
          </span>
        </div>
      </section>

      <section className="quick-grid" aria-label="Shortcuts">
        {quick.map((q) => (
          <button key={q.label} type="button" className={"quick glass glass--thin glass-spot quick--" + q.tone} onClick={() => navigate(q.to)}>
            <span className="quick__icon">
              <Icon name={q.icon} size={20} />
            </span>
            <span className="quick__text">
              <span className="quick__label">{q.label}</span>
              <span className="quick__sub">{q.sub}</span>
            </span>
            <Icon name="chevronRight" size={16} className="quick__chev" />
          </button>
        ))}
      </section>

      <section>
        <SectionHeader title="Made for you" subtitle="Auto-mixed from the live catalog each morning" action={<span className="section-tag">Updated today</span>} />
        {mixes === null ? (
          <SkeletonCards count={3} />
        ) : mixes.every((m) => m.tracks.length === 0) ? (
          <EmptyState icon="globe" title="Catalog is quiet right now" text="Mix cards appear when the music sources respond. Your offline tracks still play." />
        ) : (
          <div className="mix-grid">
            {mixes.map((mix) => {
              const first = mix.tracks[0];
              return (
                <article key={mix.key} className={"mix glass glass--thick glass-spot mix--" + mix.hue}>
                  <div className="mix__head">
                    <div className="mix__art">
                      {first ? <Artwork src={first.thumbnail} alt="" /> : <Icon name="music" size={26} />}
                      <span className="mix__glow" aria-hidden="true" />
                    </div>
                    <div className="mix__meta">
                      <h3 className="mix__title">{mix.title}</h3>
                      <p className="mix__sub">{mix.sub}</p>
                      <p className="mix__count">{mix.tracks.length ? mix.tracks.length + " tracks · play all" : "Unavailable"}</p>
                    </div>
                  </div>
                  {mix.tracks.length > 0 && (
                    <>
                      <ul className="mix__list">
                        {mix.tracks.slice(0, 3).map((t, i) => (
                          <li key={t.source + t.id + i}>
                            <button type="button" onClick={() => playOrQueue(mix.tracks, i, { label: mix.title })}>
                              <span>{t.title}</span>
                              <span className="mix__list-artist">{t.artist}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="mix__actions">
                        <button type="button" className="btn btn--glass btn--sm" onClick={() => playOrQueue(mix.tracks, 0, { label: mix.title })}>
                          <Icon name="play" size={15} />
                          <span>Play</span>
                        </button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => playOrQueue(mix.tracks, Math.floor(Math.random() * mix.tracks.length), { shuffle: true, label: mix.title })}>
                          <Icon name="shuffle" size={15} />
                          <span>Shuffle</span>
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {recent.length > 0 && (
        <section>
          <SectionHeader title="Jump back in" subtitle="Picked up from your listening history" action={<button type="button" className="text-link" onClick={() => navigate("/library?tab=recent")}>See all</button>} />
          <HScroll>
            {historyTracks(recent).map((t, i) => (
              <ArtCard
                key={t.source + t.id}
                image={t.thumbnail}
                title={t.title}
                subtitle={t.artist}
                onOpen={() => playOrQueue(historyTracks(recent), i, { label: "Recently played" })}
                onPlay={() => playOrQueue(historyTracks(recent), i, { label: "Recently played" })}
              />
            ))}
          </HScroll>
        </section>
      )}

      <section>
        <SectionHeader
          title="Your top songs"
          subtitle={top.length ? "Most replayed on this device" : "Play a few tracks and your favourites show up here"}
          action={top.length > 0 ? <button type="button" className="text-link" onClick={() => navigate("/library?tab=recent")}>History</button> : undefined}
        />
        {top.length === 0 ? (
          <EmptyState
            icon="sparkles"
            title="Nothing played yet"
            text="Start with the offline gem above, or search the catalog for something new."
            action={
              <button type="button" className="btn btn--accent btn--sm" onClick={() => navigate("/search")}>
                <Icon name="search" size={16} />
                <span>Find music</span>
              </button>
            }
          />
        ) : (
          <div className="track-list">
            {top.map((h, i) => (
              <TrackRow
                key={h.track.source + h.track.id}
                track={h.track}
                active={now?.id === h.track.id && now?.source === h.track.source}
                playing={isPlaying}
                onPlay={() => playOrQueue(topTracks, i, { label: "Top songs" })}
                secondary={h.track.artist + " · " + h.plays + (h.plays === 1 ? " play" : " plays")}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

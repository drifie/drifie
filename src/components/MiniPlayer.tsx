import { useJamStore } from "../store/jam";
import { useMusicStore } from "../store/music";
import { Artwork, Spinner } from "./ui";
import { Icon } from "./Icons";

export function MiniPlayer() {
  const track = useMusicStore((s) => s.queue[s.index] ?? null);
  const playing = useMusicStore((s) => s.isPlaying);
  const buffering = useMusicStore((s) => s.isBuffering);
  const positionMs = useMusicStore((s) => s.positionMs);
  const durationMs = useMusicStore((s) => s.durationMs);
  const playerOpen = useMusicStore((s) => s.playerOpen);
  const jamMode = useMusicStore((s) => s.jamMode);
  const jamRoom = useJamStore((s) => s.room?.id ?? null);
  if (!track) return null;

  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const isListener = jamMode === "listener";

  const openPlayer = () => useMusicStore.getState().setPlayerOpen(true);

  const toggle = () => {
    if (isListener) return;
    if (jamMode === "host") {
      if (useMusicStore.getState().isPlaying) void useJamStore.getState().hostPause();
      else void useJamStore.getState().hostPlay();
    } else {
      useMusicStore.getState().togglePlay();
    }
  };

  const next = () => {
    if (isListener) return;
    if (jamMode === "host") void useJamStore.getState().hostNext();
    else useMusicStore.getState().nextTrack();
  };

  const sub = isListener
    ? "Live in jam" + (jamRoom ? " · " + jamRoom : "") + " · " + track.artist
    : jamMode === "host"
      ? "Hosting jam · " + track.artist
      : track.artist;

  return (
    <div className={"mini-player glass glass--thick glass-spot" + (playerOpen ? " is-hidden" : "")} role="region" aria-label="Now playing bar">
      <button type="button" className="mini-player__main" onClick={openPlayer} aria-label={"Open full player: " + track.title}>
        <span className="mini-player__art-wrap">
          <Artwork className="mini-player__art" src={track.thumbnail} alt="" />
        </span>
        <span className="mini-player__meta">
          <span className="mini-player__title">{track.title}</span>
          <span className="mini-player__sub">{sub}</span>
        </span>
      </button>
      <div className="mini-player__controls">
        {isListener ? (
          <span className="mini-live" title="Playback synced with the host">
            <span className="live-dot" />
            Live
          </span>
        ) : (
          <button type="button" className="mini-btn mini-btn--play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
            {buffering ? <Spinner size={17} /> : <Icon name={playing ? "pause" : "play"} size={21} />}
          </button>
        )}
        <button type="button" className="mini-btn" onClick={next} disabled={isListener} aria-label="Next track">
          <Icon name="next" size={20} />
        </button>
      </div>
      <div className="mini-player__bar" aria-hidden="true">
        <span style={{ width: pct + "%" }} />
      </div>
    </div>
  );
}

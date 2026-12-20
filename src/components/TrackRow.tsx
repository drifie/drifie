import type { ReactNode } from "react";
import { formatTime } from "../core/storage";
import { trackKey } from "../core/track";
import type { Track } from "../core/types";
import { playOrQueue } from "../store/playback";
import { useJamStore } from "../store/jam";
import { useMusicStore } from "../store/music";
import { Icon } from "./Icons";
import { Artwork, Equalizer } from "./ui";

export function TrackRow({
  track,
  active = false,
  playing = false,
  onPlay,
  onLike,
  secondary,
  trailing,
  hideLike = false,
  hideAdd = false,
  disabled = false,
  showSource = false,
  className,
}: {
  track: Track;
  active?: boolean;
  playing?: boolean;
  onPlay?: () => void;
  onLike?: () => void;
  secondary?: string;
  trailing?: ReactNode;
  hideLike?: boolean;
  hideAdd?: boolean;
  disabled?: boolean;
  showSource?: boolean;
  className?: string;
}) {
  const key = trackKey(track);
  const liked = useMusicStore((s) => !!s.liked[key]);
  const inJam = useJamStore((s) => !!s.room);
  const toggleLike = useMusicStore((s) => s.toggleLike);

  const handlePlay = () => {
    if (disabled) return;
    if (onPlay) onPlay();
    else playOrQueue([track], 0);
  };
  const handleLike = () => {
    if (disabled) return;
    if (onLike) onLike();
    else toggleLike(track);
  };
  const handleAdd = () => {
    if (disabled) return;
    if (inJam) void useJamStore.getState().addTrack(track);
    else useMusicStore.getState().addToQueue([track]);
  };

  const hasActions = trailing || !hideLike || !hideAdd;

  return (
    <div
      className={
        "track-row glass glass--thin glass-spot" +
        (active ? " is-active" : "") +
        (disabled ? " is-disabled" : "") +
        (className ? " " + className : "")
      }
    >
      <button type="button" className="track-row__main" onClick={handlePlay} disabled={disabled} aria-label={"Play " + track.title + " by " + track.artist}>
        <span className="track-row__art">
          <Artwork src={track.thumbnail} alt="" />
          {active && (
            <span className="track-row__eq">
              <Equalizer playing={playing} />
            </span>
          )}
        </span>
        <span className="track-row__meta">
          <span className="track-row__title">{track.title}</span>
          <span className="track-row__sub">
            {secondary ?? track.artist}
            {showSource ? " · " + (track.quality || track.source) : ""}
          </span>
        </span>
        {track.durationSec > 0 && <span className="track-row__time">{formatTime(track.durationSec * 1000)}</span>}
      </button>
      {hasActions && (
        <div className="track-row__actions">
          {!hideLike && (
            <button
              type="button"
              className={"row-btn row-btn--like" + (liked ? " is-liked" : "")}
              onClick={handleLike}
              aria-label={liked ? "Remove from Liked Songs" : "Add to Liked Songs"}
              aria-pressed={liked}
              disabled={disabled}
            >
              <Icon name="heart" size={18} filled={liked} />
            </button>
          )}
          {trailing}
          {!hideAdd && (
            <button type="button" className="row-btn row-btn--add" onClick={handleAdd} aria-label="Add to queue" disabled={disabled}>
              <Icon name="plus" size={19} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

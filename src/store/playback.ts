import type { Track } from "../core/types";
import { useJamStore } from "./jam";
import { useMusicStore } from "./music";

// Every "play this" button goes through here: in a jam room the track is
// queued for everyone, otherwise it starts local playback.
export function playOrQueue(
  tracks: Track[],
  startIndex = 0,
  opts: { shuffle?: boolean; label?: string; queueAll?: boolean } = {},
): void {
  const jam = useJamStore.getState();
  const music = useMusicStore.getState();
  const list = tracks.filter((t) => t && t.id);
  if (!list.length) return;
  if (jam.room) {
    if (opts.queueAll) {
      void jam.addTracks(list);
    } else {
      const track = list[Math.min(Math.max(0, startIndex), list.length - 1)];
      if (track) void jam.addTrack(track);
    }
    return;
  }
  if (opts.shuffle) {
    music.playTracks(list, startIndex, { shuffle: true, label: opts.label });
  } else {
    music.playTracks(list, startIndex, { label: opts.label });
  }
}

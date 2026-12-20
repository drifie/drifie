import type { Track } from "./types";

export function trackKey(track: Pick<Track, "id" | "source"> | null | undefined): string {
  return track ? track.source + ":" + track.id : "";
}

export function dedupeTracks(list: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of list) {
    const k = trackKey(t);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

export function isPlayable(track: Track | null | undefined): track is Track {
  if (!track) return false;
  if (track.source === "youtube") return !!track.id;
  return !!track.streamUrl;
}

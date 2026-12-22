export interface Track {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  thumbnail: string;
  // Direct playable CDN URL (JioSaavn tracks). When present the
  // player uses it as-is and never calls the backend stream resolver.
  streamUrl?: string;
  streamExpiresAt?: number;
  // Original-file download URL, only set when the artist allows
  // downloads (Jamendo audiodownload / Audius downloadable original).
  // Used by the offline-download feature instead of streamUrl.
  downloadUrl?: string;
  // Human-readable audio quality label, e.g. "FLAC" (Jamendo stream),
  // "FLAC original" / "WAV original" / "MP3 stream" (Audius).
  quality?: string;
  source?: "youtube" | "jiosaavn" | "local" | "jamendo" | "audius";
  // Album (JioSaavn songs) for Library > Albums and the album page.
  album?: string;
  albumId?: string;
  // When the song entered the Library (liked / added to a playlist).
  addedAt?: number;
  // Bundled timed lyrics (local tracks only): used directly by the
  // player without any network lookup.
  lyrics?: { timeMs: number; text: string }[];
}

export type MemberRole = "host" | "participant";

export interface Member {
  id: string;
  name: string;
  role: MemberRole;
  joinedAt: number;
}

export interface RoomSnapshot {
  id: string;
  hostId: string;
  members: Member[];
  queue: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  positionMs: number;
  // Server-clock anchor (optional for older snapshots).
  serverNowMs?: number;
  playingStartedAt?: number | null;
  playingOffsetMs?: number;
}
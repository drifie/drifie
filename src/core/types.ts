export type TrackSource = "youtube" | "jiosaavn" | "audius" | "jamendo" | "local";

export interface LyricLine {
  timeMs: number | null;
  text: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  thumbnail: string;
  source: TrackSource;
  streamUrl?: string;
  downloadUrl?: string;
  quality?: string;
  album?: string;
  year?: string;
  lyrics?: LyricLine[];
}

export interface ArtistCard {
  id: string;
  name: string;
  thumbnail: string;
}

export interface ArtistDetails extends ArtistCard {
  followers?: string;
  verified?: boolean;
  bio?: string;
}

export interface AlbumCard {
  id: string;
  name: string;
  thumbnail: string;
  year?: string;
  artist?: string;
  songCount?: string;
}

export interface PlaylistCard {
  id: string;
  name: string;
  thumbnail: string;
  songCount?: string;
}

export interface PlaylistDetails extends PlaylistCard {
  description?: string;
  songs: Track[];
}

export interface AlbumDetails {
  id: string;
  name: string;
  thumbnail: string;
  artist: string;
  year?: string;
  songCount: number;
  songs: Track[];
}

export interface ArtistProfile extends ArtistCard {
  followers?: string;
  verified?: boolean;
  bio?: string;
  songs: Track[];
  albums: AlbumCard[];
  similar: ArtistCard[];
}

export interface SearchBundle {
  tracks: Track[];
  artists: ArtistCard[];
  albums: AlbumCard[];
  playlists: PlaylistCard[];
  lossless: Track[];
}

export interface LyricsResult {
  synced: boolean;
  lines: LyricLine[];
}

export interface Member {
  id: string;
  name: string;
  role: "host" | "participant";
  joinedAt: number;
}

export interface RoomSnapshot {
  id: string;
  hostId: string | null;
  members: Member[];
  queue: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  positionMs: number;
  serverNowMs?: number;
  playingStartedAt?: number | null;
  playingOffsetMs?: number;
}

export interface HistoryEntry {
  track: Track;
  plays: number;
  lastAt: number;
}

export interface SearchTerm {
  query: string;
  count: number;
  lastAt: number;
}

export interface UserProfile {
  name: string;
  avatar: string;
}

export type RepeatMode = "off" | "all" | "one";
export type ThemeMode = "system" | "light" | "dark";

export interface AppSettings {
  tint: number;
  theme: ThemeMode;
  lockHash: string | null;
}

export interface DownloadEntry {
  id: string;
  track: Track;
  fileName: string;
  uri?: string;
  objectUrl?: string;
  mime?: string;
  size: number;
  savedAt: number;
}

export interface Toast {
  id: string;
  message: string;
  kind: "info" | "success" | "error";
}

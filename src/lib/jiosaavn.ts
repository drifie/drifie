import type { Track } from "./types";

// Unofficial JioSaavn public API mirrors (sumitkolhe API shape).
// Personal-mode search + stream source: no API key, CORS-open, so
// the web app / APK can call it directly with our own backend off.
// These mirrors are third-party hosted and can go down (one known
// mirror already answers 402), so we try them in order and the
// caller falls back to the backend (YouTube) search.
const MIRRORS = [
  "https://jiosaavn-api-sage.vercel.app",
  "https://jiosaavn-api-one-rho.vercel.app",
];

export interface SaavnPlaylist {
  id: string;
  title: string;
  thumbnail: string;
  songCount?: string;
}

function pickImage(image: any): string {
  if (!Array.isArray(image) || image.length === 0) return "";
  const big = image.find((x: any) => x?.quality === "500x500" && x?.url);
  return String(big?.url ?? image[image.length - 1]?.url ?? "");
}

function artistString(song: any): string {
  const a = song?.artists;
  if (typeof a === "string" && a.trim()) return a;
  if (Array.isArray(a?.primary)) {
    const names = a.primary.map((x: any) => x?.name).filter(Boolean);
    if (names.length > 0) return names.join(", ");
  }
  if (typeof a?.primaryArtists === "string" && a.primaryArtists.trim()) {
    return a.primaryArtists;
  }
  if (typeof song?.artist === "string" && song.artist.trim()) return song.artist;
  return "Unknown artist";
}

function bestStream(song: any): string | undefined {
  const dl = song?.downloadUrl;
  if (!Array.isArray(dl) || dl.length === 0) return undefined;
  for (const q of ["320kbps", "160kbps", "96kbps", "48kbps", "12kbps"]) {
    const hit = dl.find((x: any) => x?.quality === q && x?.url);
    if (hit) return String(hit.url);
  }
  const last = dl[dl.length - 1];
  return last?.url ? String(last.url) : undefined;
}

function mapSong(s: any): Track {
  return {
    id: String(s.id),
    source: "jiosaavn",
    title: String(s.name ?? s.title ?? "Untitled"),
    artist: artistString(s),
    durationSec: Number(s.duration ?? 0) || 0,
    thumbnail: pickImage(s.image),
    streamUrl: bestStream(s),
    album: s.album?.name ? String(s.album.name) : undefined,
    albumId: s.album?.id ? String(s.album.id) : undefined,
  };
}

async function fetchFirst(path: string): Promise<any | null> {
  for (const base of MIRRORS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      let res: Response;
      try {
        res = await fetch(`${base}${path}`, { signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      return await res.json();
    } catch {
      // Try the next mirror.
    }
  }
  return null;
}

function songsFrom(data: any): Track[] {
  const d = data?.data;
  const list = Array.isArray(d)
    ? d
    : Array.isArray(d?.results)
      ? d.results
      : Array.isArray(d?.songs)
        ? d.songs
        : [];
  return list
    .filter((s: any) => s?.id)
    .map(mapSong)
    .filter((t: Track) => !!t.streamUrl);
}

export async function searchJioSaavn(query: string, limit = 25): Promise<Track[]> {
  const data = await fetchFirst(
    `/api/search/songs?query=${encodeURIComponent(query)}&page=0&limit=${limit}`,
  );
  return data ? songsFrom(data) : [];
}

export interface SaavnAlbumHit {
  id: string;
  name: string;
  artist: string;
  thumbnail: string;
  year?: string;
}

export async function searchJioSaavnAlbums(query: string, limit = 12): Promise<SaavnAlbumHit[]> {
  const data = await fetchFirst(
    `/api/search/albums?query=${encodeURIComponent(query)}&limit=${limit}`,
  );
  const results = data?.data?.results;
  if (!Array.isArray(results)) return [];
  return results
    .filter((a: any) => a?.id)
    .map((a: any) => ({
      id: String(a.id),
      name: String(a.name ?? a.title ?? "Album"),
      artist: Array.isArray(a.artists?.primary)
        ? a.artists.primary.map((x: any) => x?.name).filter(Boolean).join(", ")
        : String(a.artist ?? ""),
      thumbnail: pickImage(a.image),
      year: a.year != null ? String(a.year) : undefined,
    }));
}

export async function searchJioSaavnPlaylists(
  query: string,
  limit = 12,
): Promise<SaavnPlaylist[]> {
  const data = await fetchFirst(
    `/api/search/playlists?query=${encodeURIComponent(query)}&limit=${limit}`,
  );
  const results = data?.data?.results;
  if (!Array.isArray(results)) return [];
  return results
    .filter((p: any) => p?.id)
    .map((p: any) => ({
      id: String(p.id),
      title: String(p.name ?? p.title ?? "Playlist"),
      thumbnail: pickImage(p.image),
      songCount:
        p.songCount != null ? String(p.songCount) : undefined,
    }));
}

export async function getJioSaavnPlaylistSongs(id: string): Promise<Track[]> {
  const data = await fetchFirst(`/api/playlists?id=${encodeURIComponent(id)}`);
  return data ? songsFrom(data) : [];
}

export async function getJioSaavnSuggestions(
  songId: string,
  limit = 15,
): Promise<Track[]> {
  const data = await fetchFirst(
    `/api/songs/${encodeURIComponent(songId)}/suggestions?limit=${limit}`,
  );
  return data ? songsFrom(data) : [];
}

// Fresh single-track fetch (new CDN stream URL). Used to revive
// saved/history/queue tracks whose stored stream URL has expired.
export async function getJioSaavnTrack(id: string): Promise<Track | null> {
  const data = await fetchFirst(`/api/songs/${encodeURIComponent(id)}`);
  if (!data) return null;
  const d = data?.data;
  const arr = Array.isArray(d) ? d : d ? [d] : [];
  const tracks = arr
    .filter((s: any) => s?.id)
    .map(mapSong)
    .filter((t: Track) => !!t.streamUrl);
  return tracks.find((t) => t.id === id) ?? tracks[0] ?? null;
}

export interface SaavnArtist {
  id: string;
  name: string;
  thumbnail: string;
}

export async function searchJioSaavnArtists(
  query: string,
  limit = 12,
): Promise<SaavnArtist[]> {
  const data = await fetchFirst(
    `/api/search/artists?query=${encodeURIComponent(query)}&limit=${limit}`,
  );
  const results = data?.data?.results;
  if (!Array.isArray(results)) return [];
  return results
    .filter((a: any) => a?.id)
    .map((a: any) => ({
      id: String(a.id),
      name: String(a.name ?? "Unknown artist"),
      thumbnail: pickImage(a.image),
    }));
}

function fmtFollowers(n: any): string | undefined {
  const num = Number(n);
  if (!num || isNaN(num)) return undefined;
  if (num >= 100000) return `${(num / 100000).toFixed(1).replace(/\.0$/, "")}L followers`;
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, "")}K followers`;
  return `${num} followers`;
}

export async function getJioSaavnArtist(
  id: string,
): Promise<{
  name: string;
  thumbnail: string;
  followers?: string;
  verified?: boolean;
  bio?: string;
} | null> {
  const data = await fetchFirst(`/api/artists/${encodeURIComponent(id)}`);
  const d = data?.data;
  if (!d || !d.id) return null;
  return {
    name: String(d.name ?? "Unknown artist"),
    thumbnail: pickImage(d.image),
    followers: fmtFollowers(d.followerCount ?? d.fanCount),
    verified: !!d.isVerified,
    bio: typeof d.bio === "string" && d.bio.trim() ? d.bio.trim() : undefined,
  };
}

export async function getJioSaavnArtistSongs(
  id: string,
  page = 0,
  limit = 50,
): Promise<Track[]> {
  const data = await fetchFirst(
    `/api/artists/${encodeURIComponent(id)}/songs?page=${page}&limit=${limit}`,
  );
  return data ? songsFrom(data) : [];
}

export interface SaavnAlbum {
  id: string;
  name: string;
  thumbnail: string;
  year?: string;
  songCount?: string;
}

export async function getJioSaavnArtistAlbums(id: string): Promise<SaavnAlbum[]> {
  const data = await fetchFirst(
    `/api/artists/${encodeURIComponent(id)}/albums?limit=50&page=0`,
  );
  const albums = data?.data?.albums;
  if (!Array.isArray(albums)) return [];
  return albums
    .filter((a: any) => a?.id)
    .map((a: any) => ({
      id: String(a.id),
      name: String(a.name ?? a.title ?? "Album"),
      thumbnail: pickImage(a.image),
      year: a.year != null ? String(a.year) : undefined,
      songCount: a.songCount != null ? String(a.songCount) : undefined,
    }));
}

export async function getJioSaavnAlbum(id: string): Promise<SaavnAlbum | null> {
  const data = await fetchFirst(`/api/albums?id=${encodeURIComponent(id)}`);
  const d = data?.data;
  if (!d || !d.id) return null;
  return {
    id: String(d.id),
    name: String(d.name ?? d.title ?? "Album"),
    thumbnail: pickImage(d.image),
    year: d.year != null ? String(d.year) : undefined,
    songCount:
      d.songCount != null
        ? String(d.songCount)
        : Array.isArray(d.songs)
          ? String(d.songs.length)
          : undefined,
  };
}

export async function getJioSaavnAlbumSongs(id: string): Promise<Track[]> {
  const data = await fetchFirst(`/api/albums?id=${encodeURIComponent(id)}`);
  return data ? songsFrom(data) : [];
}

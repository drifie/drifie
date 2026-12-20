import type {
  AlbumCard,
  AlbumDetails,
  ArtistCard,
  ArtistProfile,
  PlaylistCard,
  PlaylistDetails,
  Track,
} from "./types";
import { decodeEntities } from "./format";

// JioSaavn public metadata + stream URLs. Two community mirrors are tried
// in order; the last working mirror becomes the preferred one.
const MIRRORS = [
  "https://jiosaavn-api-sage.vercel.app",
  "https://jiosaavn-api-one-rho.vercel.app",
];
let preferred = 0;

async function fetchPath(path: string, timeoutMs = 11000): Promise<any | null> {
  const order = [preferred, (preferred + 1) % MIRRORS.length];
  for (const idx of order) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(MIRRORS[idx] + path, {
        signal: ctrl.signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) continue;
      const json = await res.json();
      preferred = idx;
      return json;
    } catch {
      /* try the other mirror */
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

function pickImage(image: any): string {
  if (typeof image === "string") return image;
  if (!Array.isArray(image) || image.length === 0) return "";
  const big = image.find((x: any) => x?.quality === "500x500" && x?.url);
  return String(big?.url ?? image[image.length - 1]?.url ?? "");
}

function clean(input: unknown): string {
  return decodeEntities(String(input ?? "")).trim();
}

function artistsString(artists: any): string {
  if (!artists) return "";
  if (typeof artists === "string") return clean(artists);
  const names: string[] = [];
  if (Array.isArray(artists.primary)) {
    for (const a of artists.primary) {
      const n = clean(a?.name ?? a?.title);
      if (n) names.push(n);
    }
  }
  if (!names.length && Array.isArray(artists.all)) {
    for (const a of artists.all) {
      const n = clean(a?.name ?? a?.title);
      if (n) names.push(n);
    }
  }
  return names.join(", ");
}

function artistString(song: any): string {
  const fromObj = artistsString(song?.artists);
  if (fromObj) return fromObj;
  if (Array.isArray(song?.artists?.primary)) {
    /* handled above */
  }
  const primary = clean(song?.primaryArtists ?? song?.artists?.primaryArtists ?? "");
  if (primary) return primary;
  if (typeof song?.artists === "string" && song.artists.trim()) return clean(song.artists);
  if (typeof song?.artist === "string" && song.artist.trim()) return clean(song.artist);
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

function mapSong(s: any): Track | null {
  const streamUrl = bestStream(s);
  if (!s?.id || !streamUrl) return null;
  const albumName =
    typeof s.album === "string" ? clean(s.album) : s.album?.name ? clean(s.album.name) : undefined;
  return {
    id: String(s.id),
    source: "jiosaavn",
    title: clean(s.name ?? s.title) || "Untitled",
    artist: artistString(s),
    durationSec: Number(s.duration ?? 0) || 0,
    thumbnail: pickImage(s.image),
    streamUrl,
    quality: "320 kbps",
    album: albumName && albumName !== "Unknown" ? albumName : undefined,
    year: s.year ? String(s.year) : undefined,
  };
}

function tracksFrom(data: any): Track[] {
  const d = data?.data;
  const list = Array.isArray(d)
    ? d
    : Array.isArray(d?.results)
      ? d.results
      : Array.isArray(d?.songs)
        ? d.songs
        : [];
  return list.map(mapSong).filter((t: Track | null): t is Track => !!t);
}

function mapArtistItem(a: any): ArtistCard | null {
  const id = a?.id ? String(a.id) : "";
  const name = clean(a?.name ?? a?.title);
  if (!id || !name) return null;
  return { id, name, thumbnail: pickImage(a.image) };
}

function mapAlbumItem(a: any): AlbumCard | null {
  const id = a?.id ? String(a.id) : "";
  const name = clean(a?.name ?? a?.title);
  if (!id || !name) return null;
  return {
    id,
    name,
    thumbnail: pickImage(a.image),
    year: a?.year ? String(a.year) : undefined,
    artist: a?.artist ? clean(a.artist) : a?.artists ? artistsString(a.artists) : undefined,
    songCount: a?.songCount ? String(a.songCount) : undefined,
  };
}

function mapPlaylistItem(p: any): PlaylistCard | null {
  const id = p?.id ? String(p.id) : "";
  const name = clean(p?.name ?? p?.title);
  if (!id || !name) return null;
  return { id, name, thumbnail: pickImage(p.image), songCount: p?.songCount ? String(p.songCount) : undefined };
}

function bioText(bio: any): string {
  if (typeof bio === "string") return clean(bio);
  if (Array.isArray(bio)) {
    return bio
      .map((b) => clean(typeof b === "string" ? b : b?.text))
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

export async function searchSongs(query: string, limit = 25): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const data = await fetchPath(
    "/api/search/songs?query=" + encodeURIComponent(q) + "&page=0&limit=" + limit,
  );
  return data ? tracksFrom(data) : [];
}

export async function getSong(id: string): Promise<Track | null> {
  const data = await fetchPath("/api/songs/" + encodeURIComponent(id));
  return data ? (tracksFrom(data)[0] ?? null) : null;
}

export async function getSuggestions(id: string, limit = 10): Promise<Track[]> {
  const data = await fetchPath(
    "/api/songs/" + encodeURIComponent(id) + "/suggestions?limit=" + limit,
  );
  return data ? tracksFrom(data) : [];
}

export interface GlobalSearchResult {
  artists: ArtistCard[];
  albums: AlbumCard[];
  playlists: PlaylistCard[];
}

export async function globalSearch(query: string, limit = 8): Promise<GlobalSearchResult | null> {
  const q = query.trim();
  if (!q) return { artists: [], albums: [], playlists: [] };
  // /api/search returns film/combined "artist" rows with ids that the
  // /api/artists/:id endpoint rejects; the real artist ids (and proper
  // portraits) come from /api/search/artists and topQuery.
  const [data, realArtists] = await Promise.all([
    fetchPath("/api/search?query=" + encodeURIComponent(q) + "&limit=" + limit),
    searchArtists(q, limit),
  ]);
  const d = data?.data;
  const rawAlbums = d?.albums?.results ?? [];
  const rawPlaylists = d?.playlists?.results ?? [];
  const top = d?.topQuery?.results ?? [];
  const artists: ArtistCard[] = [];
  const seenA = new Set<string>();
  for (const item of [...realArtists, ...top.filter((x: any) => x?.type === "artist")]) {
    const a = mapArtistItem(item);
    if (a && !seenA.has(a.id)) {
      seenA.add(a.id);
      artists.push(a);
    }
  }
  if (!d && !artists.length) return null;
  return {
    artists,
    albums: rawAlbums.map(mapAlbumItem).filter((x: AlbumCard | null): x is AlbumCard => !!x),
    playlists: rawPlaylists.map(mapPlaylistItem).filter((x: PlaylistCard | null): x is PlaylistCard => !!x),
  };
}

export async function searchArtists(query: string, limit = 10): Promise<ArtistCard[]> {
  const q = query.trim();
  if (!q) return [];
  const data = await fetchPath("/api/search/artists?query=" + encodeURIComponent(q) + "&limit=" + limit);
  const list = data?.data?.results ?? data?.data ?? [];
  return Array.isArray(list)
    ? list.map(mapArtistItem).filter((x: ArtistCard | null): x is ArtistCard => !!x)
    : [];
}

export async function getArtist(id: string): Promise<ArtistProfile | null> {
  const data = await fetchPath("/api/artists/" + encodeURIComponent(id));
  const d = data?.data;
  if (!d?.id) return null;
  const [songsRes] = await Promise.all([
    fetchPath("/api/artists/" + encodeURIComponent(id) + "/songs?page=0&limit=30"),
  ]);
  const songs = tracksFrom(songsRes);
  const albums = (Array.isArray(d.topAlbums) ? d.topAlbums : [])
    .map(mapAlbumItem)
    .filter((x: AlbumCard | null): x is AlbumCard => !!x);
  const similar = (Array.isArray(d.similarArtists) ? d.similarArtists : [])
    .map(mapArtistItem)
    .filter((x: ArtistCard | null): x is ArtistCard => !!x);
  const followersRaw = Number(d.followerCount ?? d.fanCount ?? 0);
  const bio = bioText(d.bio);
  return {
    id: String(d.id),
    name: clean(d.name ?? d.title) || "Artist",
    thumbnail: pickImage(d.image),
    verified: !!d.isVerified,
    followers: followersRaw > 0 ? String(followersRaw) : undefined,
    bio: bio ? (bio.length > 460 ? bio.slice(0, 457).trimEnd() + "..." : bio) : undefined,
    songs,
    albums,
    similar,
  };
}

export async function getArtistSongs(id: string, limit = 30): Promise<Track[]> {
  const data = await fetchPath(
    "/api/artists/" + encodeURIComponent(id) + "/songs?page=0&limit=" + limit,
  );
  return tracksFrom(data);
}

export async function getAlbum(id: string): Promise<AlbumDetails | null> {
  const data = await fetchPath("/api/albums?id=" + encodeURIComponent(id));
  const d = data?.data;
  if (!d?.id) return null;
  const songs = tracksFrom({ data: { songs: d.songs ?? [] } });
  const artist = artistsString(d.artists) || clean(d.artist) || "Various artists";
  return {
    id: String(d.id),
    name: clean(d.name ?? d.title) || "Album",
    thumbnail: pickImage(d.image),
    artist,
    year: d.year ? String(d.year) : undefined,
    songCount: songs.length,
    songs,
  };
}

export async function getPlaylist(id: string): Promise<PlaylistDetails | null> {
  const data = await fetchPath("/api/playlists?id=" + encodeURIComponent(id));
  const d = data?.data;
  if (!d?.id) return null;
  const songs = tracksFrom({ data: { songs: d.songs ?? [] } });
  return {
    id: String(d.id),
    name: clean(d.name ?? d.title) || "Playlist",
    thumbnail: pickImage(d.image),
    description: d.description ? clean(d.description) : undefined,
    songCount: songs.length ? String(songs.length) : undefined,
    songs,
  };
}

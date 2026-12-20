import { apiBase } from "./config";
import { cleanTitle } from "./format";
import { globalSearch, searchSongs } from "./jiosaavn";
import { searchLossless } from "./lossless";
import { dedupeTracks } from "./track";
import type {
  AlbumCard,
  ArtistCard,
  LyricsResult,
  PlaylistCard,
  SearchBundle,
  Track,
} from "./types";

export async function fetchJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 15000,
): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function backendSearch(query: string): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const data = await fetchJson<{ tracks?: any[] }>(
    apiBase() + "/api/search?q=" + encodeURIComponent(q),
    undefined,
    20000,
  );
  const list = Array.isArray(data?.tracks) ? data.tracks : [];
  return list
    .filter((t) => t && t.id)
    .map((t) => ({
      id: String(t.id),
      source: "youtube" as const,
      title: String(t.title ?? "Untitled"),
      artist: String(t.artist ?? "Unknown artist"),
      durationSec: Number(t.durationSec ?? 0) || 0,
      thumbnail: String(t.thumbnail ?? ""),
      quality: "YouTube audio",
    }));
}

export async function resolveYoutubeUrl(videoId: string): Promise<string | null> {
  const data = await fetchJson<{ audioUrl?: string }>(
    apiBase() + "/api/stream/" + encodeURIComponent(videoId),
    undefined,
    25000,
  );
  return data?.audioUrl ? String(data.audioUrl) : null;
}

export function playableUrl(track: Track): string | null {
  if (track.source === "youtube") {
    return apiBase() + "/api/audio/" + encodeURIComponent(track.id);
  }
  const raw = track.streamUrl;
  if (!raw) return null;
  if (/^https?:/i.test(raw) || raw.startsWith("/") || raw.startsWith("file:") || raw.startsWith("capacitor:")) {
    return raw;
  }
  return raw;
}

const lyricsCache = new Map<string, LyricsResult>();

export async function fetchLyrics(track: Track): Promise<LyricsResult> {
  if (track.lyrics?.length) {
    return { synced: track.lyrics.some((l) => l.timeMs != null), lines: track.lyrics };
  }
  const key = track.source + ":" + track.id;
  const cached = lyricsCache.get(key);
  if (cached) return cached;
  const params = new URLSearchParams({
    artist: track.artist,
    title: cleanTitle(track.title) || track.title,
  });
  if (track.durationSec > 0) params.set("duration", String(Math.round(track.durationSec)));
  const data = await fetchJson<LyricsResult>(
    apiBase() + "/api/lyrics?" + params.toString(),
    undefined,
    15000,
  );
  const result: LyricsResult = {
    synced: !!data?.synced,
    lines: Array.isArray(data?.lines) ? data.lines.filter((l) => l && typeof l.text === "string") : [],
  };
  if (result.lines.length) lyricsCache.set(key, result);
  return result;
}

export interface SearchProgress extends SearchBundle {
  pending: number;
}

export async function searchEverything(
  query: string,
  onUpdate?: (progress: SearchProgress) => void,
): Promise<SearchProgress> {
  const acc: SearchProgress = {
    tracks: [],
    artists: [],
    albums: [],
    playlists: [],
    lossless: [],
    pending: 3,
  };
  const emit = () => onUpdate?.({ ...acc, tracks: [...acc.tracks], lossless: [...acc.lossless] });

  const runJio = (async () => {
    const [jioTracks, glob] = await Promise.all([searchSongs(query, 25), globalSearch(query, 8)]);
    if (jioTracks.length) acc.tracks = dedupeTracks([...jioTracks, ...acc.tracks]);
    if (glob) {
      acc.artists = glob.artists;
      acc.albums = glob.albums;
      acc.playlists = glob.playlists;
    }
    acc.pending -= 1;
    emit();
  })();

  const runBackend = (async () => {
    const yt = await backendSearch(query);
    if (yt.length) acc.tracks = dedupeTracks([...acc.tracks, ...yt]);
    acc.pending -= 1;
    emit();
  })();

  const runLossless = (async () => {
    const lossless = await searchLossless(query, 12);
    if (lossless.length) acc.lossless = dedupeTracks([...acc.lossless, ...lossless]);
    acc.pending -= 1;
    emit();
  })();

  await Promise.allSettled([runJio, runBackend, runLossless]);
  return { ...acc, pending: 0 };
}

export type { AlbumCard, ArtistCard, PlaylistCard };

export async function seedTracks(query: string, limit = 12): Promise<Track[]> {
  const jio = await searchSongs(query, limit);
  if (jio.length) return jio.slice(0, limit);
  const yt = await backendSearch(query);
  return yt.slice(0, limit);
}

import type { Track } from "./types";

// Lossless-leaning extra catalogs, same pattern as jiosaavn.ts:
// direct CDN stream URLs on the Track, no backend needed.
//
// Jamendo: official API with a free client_id (register an app at
// devportal.jamendo.com, then set VITE_JAMENDO_CLIENT_ID at build
// time). With audioformat=flac the "audio" field is a true FLAC
// stream (prod-1.storage.jamendo.com/?trackid=..&format=flac).
// "audiodownload" is only present when the artist allows downloads
// (audiodownload_allowed) - we respect that flag for downloads.
//
// Audius: open catalog, api.audius.co needs no key for search/stream
// (CORS *). Streams are transcoded MP3; lossless exists only as the
// original file download (orig_filename .flac/.wav) on tracks where
// the artist enabled downloads, exposed here as downloadUrl.

const AUDIUS_API = "https://api.audius.co/v1";
const JAMENDO_API = "https://api.jamendo.com/v3.0";

function jamendoClientId(): string {
  const fromEnv =
    typeof import.meta !== "undefined" &&
    (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
      ?.VITE_JAMENDO_CLIENT_ID;
  return (fromEnv && fromEnv.trim()) || "";
}

async function fetchJson(url: string, timeoutMs = 8000): Promise<any | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- Audius

function mapAudius(t: any): Track | null {
  // Official redirect endpoint instead of the per-node signed URL: the
  // search result's node is often down (503 / 20 s timeout in tests),
  // while /tracks/{id}/stream redirects to a healthy server (4/4 OK).
  if (!t?.id || !t?.stream?.url) return null;
  const streamUrl = `${AUDIUS_API}/tracks/${encodeURIComponent(String(t.id))}/stream?app_name=drifie`;
  const orig = String(t.orig_filename ?? "").toLowerCase();
  // Search results never include download.url, so the old check never
  // matched. Use the official original-file endpoint instead, but only
  // when the artist allows it for free (download-gated = paid purchase,
  // which Audius answers with 403). Verified: returns the real WAV/FLAC.
  const downloadable =
    t.is_downloadable === true &&
    t.is_original_available === true &&
    t.is_download_gated !== true;
  return {
    id: `audius:${String(t.id)}`,
    source: "audius",
    title: String(t.title ?? "Untitled"),
    artist: String(t.user?.name ?? "Unknown artist"),
    durationSec: Number(t.duration ?? 0) || 0,
    thumbnail: String(t.artwork?.["480x480"] ?? t.artwork?.["150x150"] ?? ""),
    streamUrl,
    downloadUrl: downloadable
      ? `${AUDIUS_API}/tracks/${encodeURIComponent(String(t.id))}/download?original=true&app_name=drifie`
      : undefined,
    quality: orig.endsWith(".flac")
      ? "FLAC original"
      : orig.endsWith(".wav")
        ? "WAV original"
        : "MP3 stream",
  };
}

export async function searchAudius(query: string, limit = 15): Promise<Track[]> {
  const data = await fetchJson(
    `${AUDIUS_API}/tracks/search?query=${encodeURIComponent(query)}&limit=${limit}`,
  );
  const list = Array.isArray(data?.data) ? data.data : [];
  return list
    .map(mapAudius)
    .filter((t: Track | null): t is Track => !!t);
}

// Fresh single-track fetch (new signed stream URL). Used to revive
// queued Audius tracks whose stored stream URL has expired.
export async function getAudiusTrack(id: string): Promise<Track | null> {
  const rawId = id.startsWith("audius:") ? id.slice("audius:".length) : id;
  const data = await fetchJson(
    `${AUDIUS_API}/tracks/${encodeURIComponent(rawId)}`,
  );
  const d = data?.data;
  const t = Array.isArray(d) ? d[0] : d;
  return t ? mapAudius(t) : null;
}

// ---------------------------------------------------------------- Jamendo

function mapJamendo(t: any): Track | null {
  const streamUrl = t?.audio ? String(t.audio) : undefined;
  if (!t?.id || !streamUrl) return null;
  const downloadAllowed = t.audiodownload_allowed === true && !!t.audiodownload;
  return {
    id: `jamendo:${String(t.id)}`,
    source: "jamendo",
    title: String(t.name ?? "Untitled"),
    artist: String(t.artist_name ?? "Unknown artist"),
    durationSec: Number(t.duration ?? 0) || 0,
    thumbnail: String(t.image ?? t.album_image ?? ""),
    streamUrl,
    downloadUrl: downloadAllowed ? String(t.audiodownload) : undefined,
    quality: "FLAC",
  };
}

export async function searchJamendo(query: string, limit = 15): Promise<Track[]> {
  const clientId = jamendoClientId();
  if (!clientId) return [];
  const params = new URLSearchParams({
    client_id: clientId,
    format: "json",
    limit: String(limit),
    search: query,
    audioformat: "flac",
    audiodlformat: "flac",
    type: "single albumtrack",
    imagesize: "300",
  });
  const data = await fetchJson(`${JAMENDO_API}/tracks/?${params.toString()}`);
  if (!data || data?.headers?.status !== "success") return [];
  const list = Array.isArray(data.results) ? data.results : [];
  return list
    .map(mapJamendo)
    .filter((t: Track | null): t is Track => !!t);
}

// Both catalogs in parallel; a failure in one never blocks the other.
export async function searchFlacProviders(
  query: string,
  limit = 15,
): Promise<Track[]> {
  const settled = await Promise.allSettled([
    searchJamendo(query, limit),
    searchAudius(query, limit),
  ]);
  const out: Track[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") out.push(...s.value);
  }
  return out;
}

import type { Track } from "./types";
import { decodeEntities } from "./format";

// Lossless-leaning catalogs streamed straight from their CDNs.
const AUDIUS_API = "https://api.audius.co/v1";
const JAMENDO_API = "https://api.jamendo.com/v3.0";

async function fetchJson(url: string, timeoutMs = 8000): Promise<any | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function mapAudius(t: any): Track | null {
  if (!t?.id) return null;
  if (t.is_streamable === false) return null;
  const id = String(t.id);
  const streamUrl = AUDIUS_API + "/tracks/" + encodeURIComponent(id) + "/stream?app_name=drifie";
  const orig = String(t.orig_filename ?? "").toLowerCase();
  const downloadable =
    t.is_downloadable === true && t.is_original_available === true && t.is_download_gated !== true;
  return {
    id: "audius:" + id,
    source: "audius",
    title: decodeEntities(String(t.title ?? "Untitled")),
    artist: decodeEntities(String(t.user?.name ?? "Unknown artist")),
    durationSec: Number(t.duration ?? 0) || 0,
    thumbnail: String(t.artwork?.["480x480"] ?? t.artwork?.["150x150"] ?? t.artwork?.["1000x1000"] ?? ""),
    streamUrl,
    downloadUrl: downloadable
      ? AUDIUS_API + "/tracks/" + encodeURIComponent(id) + "/download?original=true&app_name=drifie"
      : undefined,
    quality: orig.endsWith(".flac") ? "FLAC original" : orig.endsWith(".wav") ? "WAV original" : "MP3 stream",
    album: t.album_backlink ? undefined : undefined,
  };
}

export async function searchAudius(query: string, limit = 12): Promise<Track[]> {
  const data = await fetchJson(
    AUDIUS_API + "/tracks/search?query=" + encodeURIComponent(query) + "&limit=" + limit,
  );
  const list = Array.isArray(data?.data) ? data.data : [];
  return list.map(mapAudius).filter((t: Track | null): t is Track => !!t);
}

function mapJamendo(t: any): Track | null {
  const streamUrl = t?.audio ? String(t.audio) : undefined;
  if (!t?.id || !streamUrl) return null;
  const downloadAllowed = t.audiodownload_allowed === true && !!t.audiodownload;
  return {
    id: "jamendo:" + String(t.id),
    source: "jamendo",
    title: decodeEntities(String(t.name ?? "Untitled")),
    artist: decodeEntities(String(t.artist_name ?? "Unknown artist")),
    durationSec: Number(t.duration ?? 0) || 0,
    thumbnail: String(t.image ?? t.album_image ?? ""),
    streamUrl,
    downloadUrl: downloadAllowed ? String(t.audiodownload) : undefined,
    quality: "FLAC",
    album: t.album_name ? decodeEntities(String(t.album_name)) : undefined,
  };
}

function jamendoClientId(): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};
  return String(env.VITE_JAMENDO_CLIENT_ID ?? "").trim();
}

export async function searchJamendo(query: string, limit = 12): Promise<Track[]> {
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
  const data = await fetchJson(JAMENDO_API + "/tracks/?" + params.toString());
  if (!data || data?.headers?.status !== "success") return [];
  const list = Array.isArray(data.results) ? data.results : [];
  return list.map(mapJamendo).filter((t: Track | null): t is Track => !!t);
}

export async function searchLossless(query: string, limit = 12): Promise<Track[]> {
  const settled = await Promise.allSettled([searchJamendo(query, limit), searchAudius(query, limit)]);
  const out: Track[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") out.push(...s.value);
  }
  return out;
}

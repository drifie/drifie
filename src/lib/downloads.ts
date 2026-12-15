import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { apiOrigin } from "./config";
import type { Track } from "./types";

// Offline downloads: songs fetched once and stored in app storage
// (Capacitor Filesystem, Directory.Data). Registry lives in
// localStorage; playback uses convertFileSrc() URLs so downloaded
// tracks play with no network at all.

export interface DownloadedMeta {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  durationSec: number;
  path: string;
  size: number;
  downloadedAt: number;
}

const KEY = "drifie:downloads";
const DIR = "downloads";

export function loadDownloads(): DownloadedMeta[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? (JSON.parse(raw) as DownloadedMeta[]) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveRegistry(list: DownloadedMeta[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("drifie:downloads"));
}

export function getDownload(id: string): DownloadedMeta | null {
  return loadDownloads().find((d) => d.id === id) ?? null;
}

export function downloadedTrack(meta: DownloadedMeta): Track {
  return {
    id: meta.id,
    source: "local",
    title: meta.title,
    artist: meta.artist,
    durationSec: meta.durationSec,
    thumbnail: meta.thumbnail,
    streamUrl: Capacitor.convertFileSrc(meta.path),
  };
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

async function resolveSourceUrl(track: Track): Promise<string> {
  if (track.streamUrl) return track.streamUrl;
  if (track.source === "youtube" || !track.streamUrl) {
    const res = await fetch(`${apiOrigin()}/api/stream/${encodeURIComponent(track.id)}`);
    if (!res.ok) throw new Error("Stream resolve failed");
    const data: any = await res.json();
    const url = data?.url ?? data?.audioUrl;
    if (!url) throw new Error("No stream URL");
    return String(url);
  }
  throw new Error("No playable source for this song");
}

export async function downloadTrack(
  track: Track,
  onProgress?: (pct: number | null) => void,
): Promise<DownloadedMeta> {
  const existing = getDownload(track.id);
  if (existing) return existing;

  const sourceUrl = await resolveSourceUrl(track);
  const res = await fetch(sourceUrl);
  if (!res.ok && res.status !== 206) throw new Error(`Download failed (${res.status})`);

  // Stream the body with progress when content-length is known.
  let blob: Blob;
  const total = Number(res.headers.get("content-length") ?? 0);
  if (res.body && total > 0 && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.length;
        onProgress?.(Math.min(99, Math.round((received / total) * 100)));
      }
    }
    blob = new Blob(chunks as BlobPart[], { type: "audio/mp4" });
  } else {
    blob = await res.blob();
  }
  onProgress?.(99);

  const safeId = track.id.replace(/[^A-Za-z0-9_-]/g, "_") || "track";
  const path = `${DIR}/${safeId}.mp3`;
  const base64 = await blobToBase64(blob);

  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({
      path,
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
  } else {
    // Web fallback: trigger a real browser download as well as
    // keeping registry entry pointing at the blob (session only).
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${track.title} - ${track.artist}.mp3`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  const meta: DownloadedMeta = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    thumbnail: track.thumbnail,
    durationSec: track.durationSec || 0,
    path,
    size: blob.size,
    downloadedAt: Date.now(),
  };
  saveRegistry([meta, ...loadDownloads().filter((d) => d.id !== meta.id)]);
  onProgress?.(100);
  return meta;
}

export async function removeDownload(id: string): Promise<void> {
  const meta = getDownload(id);
  if (meta && Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({ path: meta.path, directory: Directory.Data });
    } catch {
      /* already gone */
    }
  }
  saveRegistry(loadDownloads().filter((d) => d.id !== id));
}

import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { apiOrigin } from "./config";
import type { Track } from "./types";

// Offline downloads: songs fetched once and stored in app storage
// (Capacitor Filesystem, Directory.Data). Registry lives in
// localStorage; playback uses convertFileSrc(<absolute file URI>) so
// downloaded tracks play with no network at all.
//
// Fixed 2026-12-16 ("downloads instantly, offline says Not supported"):
// - playback was given convertFileSrc("downloads/x.mp3") - a RELATIVE
//   path, which is not a file URL, so nothing could load;
// - every file was named .mp3 even though JioSaavn serves AAC in MP4
//   (audio/mp4); iOS picks the decoder from the extension and refuses;
// - nothing checked the body was really audio, and an entry already in
//   the registry was reported done instantly even if its file was bad.

export interface DownloadedMeta {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  durationSec: number;
  path: string;
  /** Absolute file URI from Filesystem.getUri (native). */
  uri?: string;
  mime?: string;
  size: number;
  downloadedAt: number;
}

const KEY = "drifie:downloads";
const DIR = "downloads";

// Web builds cannot keep files across reloads; their downloads live in
// memory for the session (object URLs) next to the browser file save.
const webSession = new Map<string, DownloadedMeta>();

function readRegistry(): DownloadedMeta[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? (JSON.parse(raw) as DownloadedMeta[]) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

let pruned = false;
export function loadDownloads(): DownloadedMeta[] {
  if (!Capacitor.isNativePlatform()) return [...webSession.values()];
  const list = readRegistry();
  // One-time cleanup of entries saved by the old (broken) code: no
  // absolute URI = never playable. Drop them and delete their files so
  // the song can simply be downloaded again.
  if (!pruned) {
    pruned = true;
    const bad = list.filter((d) => !d.uri);
    if (bad.length) {
      for (const d of bad) {
        void Filesystem.deleteFile({ path: d.path, directory: Directory.Data }).catch(() => {});
      }
      const good = list.filter((d) => !!d.uri);
      try {
        localStorage.setItem(KEY, JSON.stringify(good));
      } catch {
        /* ignore */
      }
      return good;
    }
  }
  return list;
}

function saveRegistry(list: DownloadedMeta[]): void {
  if (Capacitor.isNativePlatform()) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      /* ignore */
    }
  } else {
    webSession.clear();
    for (const d of list) webSession.set(d.id, d);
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
    // Native: absolute file URI -> WebView-loadable URL. Web: the
    // session object URL is stored in `uri` directly.
    streamUrl: Capacitor.isNativePlatform()
      ? Capacitor.convertFileSrc(meta.uri ?? meta.path)
      : meta.uri ?? "",
    // Real format of the saved file, for the player's quality badge.
    quality: /\.flac$/i.test(meta.path)
      ? "flac file"
      : /\.wav$/i.test(meta.path)
        ? "wav file"
        : /\.(m4a|mp4|aac)$/i.test(meta.path)
          ? "aac file"
          : "mp3 file",
  };
}

// File extension that matches the real container, so iOS picks the
// right decoder (it goes by extension for local files).
function extFor(mime: string, url: string): string {
  const m = mime.toLowerCase();
  if (m.includes("flac")) return "flac";
  if (m.includes("wav") || m.includes("wave")) return "wav";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("webm")) return "webm";
  if (m.includes("ogg") || m.includes("opus")) return "ogg";
  const fromUrl = /\.(m4a|mp4|mp3|aac|webm|ogg|opus|flac|wav)(?:$|[?#])/i.exec(url)?.[1]?.toLowerCase();
  if (fromUrl === "mp4" || fromUrl === "aac") return "m4a";
  return fromUrl || "m4a";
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
  // Prefer the artist-approved original file (lossless where the
  // provider offers it) over the transcoded stream.
  if (track.downloadUrl) return track.downloadUrl;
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
  if (existing) {
    // Only trust the registry if the file is really there.
    if (!Capacitor.isNativePlatform()) return existing;
    try {
      const st = await Filesystem.stat({ path: existing.path, directory: Directory.Data });
      if (st.size > 64 * 1024) return existing;
    } catch {
      /* missing - download again */
    }
    saveRegistry(loadDownloads().filter((d) => d.id !== existing.id));
  }

  // Jamendo/Audius: only download when the artist allows it
  // (downloadUrl is set by the provider mappers only in that case).
  if (
    (track.source === "jamendo" || track.source === "audius") &&
    !track.downloadUrl
  ) {
    throw new Error("This artist has not allowed downloads for this song");
  }

  const sourceUrl = await resolveSourceUrl(track);
  const res = await fetch(sourceUrl);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (mime && !/^(audio|video)\/|octet-stream/i.test(mime)) {
    throw new Error("Download failed: the server did not send audio");
  }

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
    blob = new Blob(chunks as BlobPart[], { type: mime || "audio/mp4" });
  } else {
    blob = await res.blob();
  }
  // A real song is hundreds of KB at least; anything tiny is an error
  // page or a cut-off response, not something to save as a "song".
  if (blob.size < 64 * 1024) throw new Error("Download failed: incomplete file");
  onProgress?.(99);

  const ext = extFor(mime || blob.type, sourceUrl);
  const safeId = track.id.replace(/[^A-Za-z0-9_-]/g, "_") || "track";
  const path = `${DIR}/${safeId}.${ext}`;
  let uri: string;

  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(blob);
    await Filesystem.writeFile({
      path,
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
    uri = (await Filesystem.getUri({ path, directory: Directory.Data })).uri;
  } else {
    // Web: save a real file for the user and keep a session object URL
    // so it also plays offline until the page is reloaded.
    uri = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = uri;
    a.download = `${track.title} - ${track.artist}.${ext}`;
    a.click();
  }

  const meta: DownloadedMeta = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    thumbnail: track.thumbnail,
    durationSec: track.durationSec || 0,
    path,
    uri,
    mime: mime || blob.type,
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

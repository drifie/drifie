import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import type { DownloadEntry, Track } from "./types";

const KEY = "drifie.v3.downloads";
const DIR = "drifie";

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// Web builds cannot keep blob files across reloads, so their downloads live
// in memory for the session. Native stores real files in Directory.Data.
const webSession = new Map<string, DownloadEntry>();

function readNativeRegistry(): DownloadEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? (JSON.parse(raw) as DownloadEntry[]) : [];
    return Array.isArray(arr) ? arr.filter((d) => d && d.id && d.track && !!d.uri) : [];
  } catch {
    return [];
  }
}

function writeNativeRegistry(list: DownloadEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function loadOfflineRegistry(): DownloadEntry[] {
  return isNative() ? readNativeRegistry() : [...webSession.values()];
}

function extensionFor(track: Track): string {
  const url = (track.downloadUrl || track.streamUrl || "").split("?")[0].toLowerCase();
  if (url.endsWith(".flac")) return "flac";
  if (url.endsWith(".wav")) return "wav";
  if (url.endsWith(".m4a") || url.endsWith(".mp4")) return "m4a";
  if (url.endsWith(".ogg")) return "ogg";
  if (url.endsWith(".webm")) return "webm";
  if (url.endsWith(".mp3")) return "mp3";
  if (track.source === "jamendo") return "flac";
  if (track.source === "youtube") return "m4a";
  return "mp3";
}

function safeName(track: Track): string {
  const raw = track.source + "-" + track.id;
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
}

function triggerBrowserSave(url: string, fileName: string): void {
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    /* ignore */
  }
}

export function offlineSource(entry: DownloadEntry | null | undefined): string | null {
  if (!entry) return null;
  if (entry.objectUrl) return entry.objectUrl;
  if (entry.uri) {
    try {
      return Capacitor.convertFileSrc(entry.uri);
    } catch {
      return entry.uri;
    }
  }
  return null;
}

export async function saveTrackOffline(track: Track, url: string): Promise<DownloadEntry> {
  if (!url) throw new Error("This track has no downloadable source");
  const ext = extensionFor(track);
  const fileName = safeName(track) + "." + ext;

  if (isNative()) {
    const path = DIR + "/" + fileName;
    const result = await Filesystem.downloadFile({
      url,
      path,
      directory: Directory.Data,
      recursive: true,
      progress: false,
    });
    const savedPath = result.path || path;
    const uriRes = await Filesystem.getUri({ path: savedPath, directory: Directory.Data });
    let size = 0;
    try {
      const stat = await Filesystem.stat({ path: savedPath, directory: Directory.Data });
      size = Number(stat.size ?? 0) || 0;
    } catch {
      /* optional */
    }
    if (size === 0) {
      throw new Error("Downloaded file is empty");
    }
    const entry: DownloadEntry = {
      id: track.source + ":" + track.id,
      track,
      fileName,
      uri: uriRes.uri,
      size,
      savedAt: Date.now(),
    };
    const list = readNativeRegistry().filter((d) => d.id !== entry.id);
    list.unshift(entry);
    writeNativeRegistry(list);
    return entry;
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error("Download failed (" + res.status + ")");
  const blob = await res.blob();
  if (blob.size < 512) throw new Error("Downloaded file is empty");
  const objectUrl = URL.createObjectURL(blob);
  const entry: DownloadEntry = {
    id: track.source + ":" + track.id,
    track,
    fileName,
    objectUrl,
    mime: blob.type || undefined,
    size: blob.size,
    savedAt: Date.now(),
  };
  const prev = webSession.get(entry.id);
  if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
  webSession.set(entry.id, entry);
  triggerBrowserSave(objectUrl, fileName);
  return entry;
}

export async function removeOfflineEntry(entry: DownloadEntry): Promise<void> {
  if (isNative()) {
    const list = readNativeRegistry();
    const target = list.find((d) => d.id === entry.id);
    writeNativeRegistry(list.filter((d) => d.id !== entry.id));
    if (target?.uri) {
      const marker = "/" + DIR + "/";
      const idx = target.uri.indexOf(marker);
      try {
        if (idx >= 0) {
          const rel = target.uri.slice(idx + marker.length);
          await Filesystem.deleteFile({ path: DIR + "/" + rel, directory: Directory.Data });
        }
      } catch {
        /* file may already be gone */
      }
    }
    return;
  }
  const existing = webSession.get(entry.id);
  if (existing?.objectUrl) URL.revokeObjectURL(existing.objectUrl);
  webSession.delete(entry.id);
}

export async function clearAllOffline(entries: DownloadEntry[]): Promise<void> {
  for (const entry of entries) {
    await removeOfflineEntry(entry).catch(() => {});
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

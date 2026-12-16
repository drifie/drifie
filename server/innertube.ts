// YouTube streaming URL resolution.
//
// We use a two-step strategy:
//   1. Try the InnerTube `player` endpoint (cheap, ~1 req per track).
//      If it returns a direct `url` (progressive/adaptive), use it.
//   2. Fall back to spawning `yt-dlp --get-url --format bestaudio`,
//      which handles signature decryption and yields a real URL.
//
// Both branches go through the same { audioUrl, expiresAt, track } shape
// the client expects.

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fetch } from "undici";
import { getCookiesPath } from "./cookies.js";

const INNER_TUBE_BASE = "https://www.youtube.com/youtubei/v1";
const WEB_API_KEY = process.env.YT_API_KEY ?? "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y_YfRv9c";
const CLIENT_VERSION = "2.20240101.00.00";

// yt-dlp binary resolution. Priority:
//   1. `YT_DLP_BIN` env var (CI / container paths)
//   2. Common absolute locations across dev hosts and Render
//   3. `<cwd>/.bin/yt-dlp[.exe]` — self-install fallback (next to server)
//   4. Bare `yt-dlp[.exe]` so PATH resolution handles Homebrew, Linux
//      packages, pipx, etc.
//
// Windows needs the `.exe` build: the extensionless release binary is a
// Linux ELF and spawn fails with ENOENT there, which previously shadowed
// a perfectly good PATH install.
export const YT_DLP_BIN_NAME =
  process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";

// Last-resort PATH lookup name (Node resolves this via PATH/PATHEXT).
const YT_DLP_PATH_BIN = YT_DLP_BIN_NAME;

function resolveYtDlpBin(): string {
  if (process.env.YT_DLP_BIN && existsSync(process.env.YT_DLP_BIN)) {
    return process.env.YT_DLP_BIN;
  }
  const candidates = [
    "/usr/local/bin/yt-dlp",          // Render build / Linux system
    "/usr/bin/yt-dlp",                // apt / system installs on Linux
    "/opt/homebrew/bin/yt-dlp",       // Homebrew (Apple Silicon)
    "/usr/local/bin/yt-dlp_macos",    // legacy Homebrew (Intel)
    "/Users/sajjankarna/Library/Python/3.13/bin/yt-dlp", // personal dev box
    `${process.cwd()}/.bin/${YT_DLP_BIN_NAME}`,   // self-install fallback
  ];
  for (const p of candidates) {
    if (process.platform === "win32" && !p.toLowerCase().endsWith(".exe")) continue;
    if (!existsSync(p)) continue;
    // A stale/wrong-platform self-install can sit at this path. Only
    // trust a candidate that actually runs.
    if (spawnSync(p, ["--version"], { encoding: "utf8" }).status !== 0) continue;
    return p;
  }
  return YT_DLP_PATH_BIN; // last resort: rely on PATH
}

// Resolve on every call so the runtime self-install (which lands the
// binary *after* module load) is visible without a server restart.
export function getYtDlpBin(): string {
  return resolveYtDlpBin();
}
// Backwards-compatible constant: resolved at module load, used by
// other modules that only need the boot-time best guess.
export const YT_DLP_BIN = resolveYtDlpBin();
export function selfInstallPath(): string {
  return `${process.cwd()}/.bin/${YT_DLP_BIN_NAME}`;
}

// Lightweight status info the dashboard / status endpoint can read.
export function ytDlpStatus(): {
  resolved: string;
  selfInstallPath: string;
  selfInstallExists: boolean;
} {
  return {
    resolved: resolveYtDlpBin(),
    selfInstallPath: selfInstallPath(),
    selfInstallExists: existsSync(selfInstallPath()),
  };
}

// macOS system Python often lacks a working CA bundle. Locate the certifi
// cacert.pem (pip-installed next to the binary) so yt-dlp can verify TLS.
function locateCertBundle(): string | undefined {
  const candidates = [
    process.env.SSL_CERT_FILE,
    "/Users/sajjankarna/Library/Python/3.13/lib/python/site-packages/certifi/cacert.pem",
    "/usr/local/lib/python3.13/site-packages/certifi/cacert.pem",
    "/opt/homebrew/lib/python3.13/site-packages/certifi/cacert.pem",
  ];
  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }
  return undefined;
}

async function innerTube(path: string, body: Record<string, unknown>): Promise<any> {
  const url = `${INNER_TUBE_BASE}/${path}?key=${WEB_API_KEY}&prettyPrint=false`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        ...body,
        context: {
          client: {
            clientName: "WEB",
            clientVersion: CLIENT_VERSION,
            hl: "en",
            gl: "US",
          },
        },
      }),
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`InnerTube ${path} failed: ${res.status}`);
  return await res.json();
}

const YT_DLP_FORMAT =
  "bestaudio[protocol^=http][ext=m4a]/bestaudio[protocol^=http]/bestaudio/best";

function ytDlpGetUrlOnce(videoId: string, extractorArgs?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    const cert = locateCertBundle();
    if (cert) env.SSL_CERT_FILE = cert;
    const args: string[] = [
      "--no-warnings",
      "--no-playlist",
      "--no-progress",
    ];
    if (extractorArgs) args.push("--extractor-args", extractorArgs);
    // Prefer http(s) audio over HLS or DASH so the returned URL works
    // in every browser without an HLS player.
    args.push("-f", YT_DLP_FORMAT, "-g");
    const cookiesPath = getCookiesPath();
    if (cookiesPath && existsSync(cookiesPath)) {
      args.push("--cookies", cookiesPath);
    }
    args.push(videoId);
    const proc = spawn(
      getYtDlpBin(),
      args,
      { stdio: ["ignore", "pipe", "pipe"], env },
    );
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => (stdout += d.toString()));
    proc.stderr.on("data", (d) => (stderr += d.toString()));
    const timeout = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error(`yt-dlp timeout (${videoId})`));
      // 40 s: on Render's free CPU, solving YouTube's JS challenge with
      // deno (needed for signed formats) can take well over 15 s.
    }, 30_000);
    proc.on("close", (code) => {
      clearTimeout(timeout);
      const url = stdout.trim().split("\n").filter(Boolean).pop();
      if (code === 0 && url) resolve(url);
      else reject(new Error(`yt-dlp exit ${code}: ${stderr.replace(/\s+/g, " ").slice(-400)}`));
    });
    proc.on("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

async function ytDlpGetUrl(videoId: string): Promise<string> {
  // Datacenter IPs (Render) are treated differently per YouTube client,
  // so try several client profiles in turn and keep every failure reason
  // (the old code only reported the first one).
  const profiles: (string | undefined)[] = [
    undefined, // yt-dlp defaults (uses cookies when present)
    "youtube:player_client=tv,web_safari",
    "youtube:player_client=mweb,web_safari,ios,android;formats=missing_pot",
    "youtube:player_client=web_embedded,tv_embedded",
  ];
  const errors: string[] = [];
  for (const prof of profiles) {
    try {
      return await ytDlpGetUrlOnce(videoId, prof);
    } catch (e: any) {
      errors.push(`[${prof ?? "default"}] ${String(e?.message ?? e).slice(0, 400)}`);
    }
  }
  throw new Error(errors.join(" ;; "));
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  thumbnail: string;
}

// --------------------------------------------------------------------------
// Search
// --------------------------------------------------------------------------
export async function searchTracks(query: string): Promise<Track[]> {
  if (!query.trim()) return [];
  const json: any = await innerTube("search", {
    query,
    params: "EgWKAQIIAVoMEA4QChADEAoQAxAEEAUQCRAFEBEQEBAVEDE",
  });

  const contents =
    json?.contents?.twoColumnSearchResultsRenderer?.primaryContents
      ?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents ?? [];

  const tracks: Track[] = [];
  for (const item of contents) {
    const v = item.videoRenderer;
    if (!v?.videoId) continue;
    tracks.push({
      id: v.videoId,
      title: v.title?.runs?.map((r: any) => r.text).join("") ?? v.title?.simpleText ?? "Untitled",
      artist:
        v.ownerText?.runs?.map((r: any) => r.text).join("") ??
        v.longBylineText?.runs?.[0]?.text ??
        "Unknown artist",
      durationSec: parseLength(v.lengthText?.simpleText ?? "0:00"),
      thumbnail:
        v.thumbnail?.thumbnails?.pop()?.url ??
        `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    });
  }
  return tracks;
}

// --------------------------------------------------------------------------
// Stream resolution — InnerTube first, yt-dlp fallback.
// --------------------------------------------------------------------------
async function resolveStreamUncached(videoId: string): Promise<{
  audioUrl: string;
  expiresAt: number;
  track: Track;
}> {
  const baseTrack: Track = {
    id: videoId,
    title: "Untitled",
    artist: "Unknown artist",
    durationSec: 0,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };

  // Race InnerTube against yt-dlp: whichever produces a playable
  // direct URL first wins. Serial fallback made first-plays take
  // 30-80s when InnerTube hung, which broke WebView playback
  // ("Not supported") on phones. HLS manifests are rejected — the
  // Android WebView audio element cannot play them.
  const innerAttempt = (async () => {
    const json: any = await innerTube("player", { video_id: videoId });
    const details = json?.videoDetails;
    const streaming = json?.streamingData ?? {};
    const expires = Number(streaming?.expiresInSeconds ?? 21540);
    const adaptive = streaming?.adaptiveFormats ?? [];
    const progressive = streaming?.formats ?? [];
    const audioOnly = adaptive
      .filter((f: any) => f.mimeType?.startsWith("audio/") && f.url)
      .sort((a: any, b: any) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
    const progressiveAudio = progressive
      .filter((f: any) => f.url)
      .sort((a: any, b: any) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
    const directUrl = audioOnly?.url ?? progressiveAudio?.url;
    if (!directUrl || directUrl.includes(".m3u8")) {
      throw new Error("no direct InnerTube url");
    }
    const track: Track = details
      ? {
          id: videoId,
          title: details.title ?? baseTrack.title,
          artist: details.author ?? baseTrack.artist,
          durationSec: Number(details.lengthSeconds ?? 0),
          thumbnail: baseTrack.thumbnail,
        }
      : baseTrack;
    return {
      audioUrl: directUrl,
      expiresAt: Date.now() + expires * 1000,
      track,
    };
  })();

  const ytAttempt = (async () => {
    const audioUrl = await ytDlpGetUrl(videoId);
    if (!audioUrl || audioUrl.includes(".m3u8")) {
      throw new Error("yt-dlp returned no playable direct url (HLS?)");
    }
    return {
      audioUrl,
      // Stream URLs typically live 6 hours.
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      track: baseTrack,
    };
  })();

  // Promise.any (not race): first SUCCESS wins; a fast InnerTube
  // failure (ciphered formats) must not sink the yt-dlp attempt.
  return Promise.any([innerAttempt, ytAttempt]);
}

// Resolve cache: stream URLs are expensive to resolve (InnerTube +
// yt-dlp fallback can take tens of seconds) and every participant /
// range request would otherwise redo it. Cache positive results
// until shortly before their expiry and share in-flight resolves.
const resolveCache = new Map<
  string,
  { audioUrl: string; expiresAt: number; track: Track }
>();
const resolveInflight = new Map<
  string,
  Promise<{ audioUrl: string; expiresAt: number; track: Track }>
>();

export async function resolveStream(
  videoId: string,
): Promise<{ audioUrl: string; expiresAt: number; track: Track }> {
  const hit = resolveCache.get(videoId);
  if (hit && hit.expiresAt > Date.now() + 120_000) return hit;
  const pending = resolveInflight.get(videoId);
  if (pending) return pending;
  const promise = (async () => {
    const r = await resolveStreamUncached(videoId);
    if (resolveCache.size > 500) {
      const oldest = resolveCache.keys().next().value;
      if (oldest) resolveCache.delete(oldest);
    }
    resolveCache.set(videoId, r);
    return r;
  })().finally(() => {
    resolveInflight.delete(videoId);
  });
  resolveInflight.set(videoId, promise);
  return promise;
}

export interface LyricLine {
  timeMs: number | null;
  text: string;
}

// Lyrics via LRCLIB (free, no API key): exact-match lookup with a few
// title/artist variants because YouTube titles carry clutter like
// "(Official Audio)" and trailing artist suffixes.
export async function getLyrics(
  artist: string,
  title: string,
  durationSec?: number,
): Promise<{ synced: boolean; lines: LyricLine[] } | null> {
  const firstSegment = (s: string) => s.split("|")[0].trim();
  const stripBrackets = (s: string) =>
    s
      .split("|")[0]
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const cleanTitle = stripBrackets(title);
  const firstArtist = (artist || "").split(",")[0].trim();
  const candidates: Array<{ artist_name: string; track_name: string }> = [];
  const seen = new Set<string>();
  const add = (a: string, t: string) => {
    const key = `${a.toLowerCase()}|${t.toLowerCase()}`;
    if (a && t && !seen.has(key)) {
      seen.add(key);
      candidates.push({ artist_name: a, track_name: t });
    }
  };
  add(firstArtist, cleanTitle);
  add(artist, cleanTitle);
  // YouTube titles often end with the real artist name after the
  // song title ("Ranjhea Cheema Y") while the channel name (used as
  // artist) never matches LRCLIB. Try suffixes as the artist.
  const cleanWords = cleanTitle.split(/\s+/).filter(Boolean);
  for (const len of [2, 1, 3]) {
    if (cleanWords.length > len) {
      add(
        cleanWords.slice(-len).join(" "),
        cleanWords.slice(0, -len).join(" "),
      );
    }
  }
  const secondSegArtist = title.split("|")[1]?.split(",")[0]?.trim();
  if (secondSegArtist) {
    const esc = secondSegArtist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const titleForSeg = cleanTitle.replace(new RegExp(`\\s+${esc}$`, "i"), "").trim();
    add(secondSegArtist, titleForSeg || cleanTitle);
  }
  add(firstArtist, firstSegment(title));
  add(artist, firstSegment(title));
  if (cleanTitle.includes(" - ")) add(firstArtist, cleanTitle.split(" - ")[0].trim());

  // Pass 1 without duration (LRCLIB exact-matches duration when it
  // is sent, which breaks most lookups); pass 2 with duration only
  // as a disambiguation fallback.
  for (const withDuration of [false, true]) {
    if (withDuration && !(durationSec && durationSec > 0)) continue;
    for (const c of candidates) {
      try {
        const params = new URLSearchParams({
          artist_name: c.artist_name,
          track_name: c.track_name,
        });
        if (withDuration) params.set("duration", String(Math.round(durationSec!)));
        const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
          headers: { "User-Agent": "drifie/0.1 (music player)" },
        });
        if (!res.ok) continue;
        const data: any = await res.json();
        const syncedRaw = typeof data?.syncedLyrics === "string" ? data.syncedLyrics.trim() : "";
        if (syncedRaw) {
          const lines: LyricLine[] = [];
          for (const rawLine of syncedRaw.split("\n")) {
            const m = rawLine.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/);
            if (!m) continue;
            const ms = Math.round(parseFloat(`0.${m[3] ?? "0"}`) * 1000);
            const timeMs = (Number(m[1]) * 60 + Number(m[2])) * 1000 + ms;
            const text = m[4].trim();
            if (text) lines.push({ timeMs, text });
          }
          if (lines.length > 0) return { synced: true, lines };
        }
        const plainRaw = typeof data?.plainLyrics === "string" ? data.plainLyrics.trim() : "";
        if (plainRaw) {
          const lines = plainRaw
            .split("\n")
            .map((text: string) => text.trim())
            .filter(Boolean)
            .map((text: string) => ({ timeMs: null, text }));
          if (lines.length > 0) return { synced: false, lines };
        }
      } catch {
        continue;
      }
    }
  }

  // Fuzzy search fallback (same as the client's direct path): exact
  // matches miss whenever title/artist differ even slightly.
  const parseLyrics = (data: any): { synced: boolean; lines: LyricLine[] } | null => {
    const syncedRaw = typeof data?.syncedLyrics === "string" ? data.syncedLyrics.trim() : "";
    if (syncedRaw) {
      const lines: LyricLine[] = [];
      for (const rawLine of syncedRaw.split("\n")) {
        const m = rawLine.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/);
        if (!m) continue;
        const ms = Math.round(parseFloat(`0.${m[3] ?? "0"}`) * 1000);
        const text = m[4].trim();
        if (text) lines.push({ timeMs: (Number(m[1]) * 60 + Number(m[2])) * 1000 + ms, text });
      }
      if (lines.length > 0) return { synced: true, lines };
    }
    const plainRaw = typeof data?.plainLyrics === "string" ? data.plainLyrics.trim() : "";
    if (plainRaw) {
      const lines = plainRaw
        .split("\n")
        .map((text: string) => text.trim())
        .filter(Boolean)
        .map((text: string) => ({ timeMs: null, text }));
      if (lines.length > 0) return { synced: false, lines };
    }
    return null;
  };
  const queries = [`${firstArtist} ${cleanTitle}`.trim(), cleanTitle].filter(
    (q, i, arr) => q && arr.indexOf(q) === i,
  );
  for (const q of queries) {
    try {
      const params = new URLSearchParams({ q });
      const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
        headers: { "User-Agent": "drifie/0.1 (music player)" },
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const items: any[] = Array.isArray(data) ? data : [];
      const withLyrics = items
        .map((it) => ({ it, lyrics: parseLyrics(it) }))
        .filter((x) => x.lyrics);
      const syncedOnes = withLyrics.filter((x) => x.lyrics?.synced);
      if (syncedOnes.length > 0) {
        if (durationSec && durationSec > 0) {
          let best = syncedOnes[0];
          let bestDiff = Infinity;
          for (const x of syncedOnes) {
            const d =
              typeof x.it?.duration === "number" ? Math.abs(x.it.duration - durationSec) : Infinity;
            if (d < bestDiff) {
              bestDiff = d;
              best = x;
            }
          }
          if (bestDiff <= 20 && best.lyrics) return best.lyrics;
        }
        if (syncedOnes[0].lyrics) return syncedOnes[0].lyrics;
      }
      if (withLyrics.length > 0 && withLyrics[0].lyrics) return withLyrics[0].lyrics;
    } catch {
      continue;
    }
  }
  return null;
}

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------
function parseLength(text: string): number {
  const parts = text.split(":").map((p) => Number(p));
  if (parts.some(isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}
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

export async function searchJioSaavn(query: string, limit = 25): Promise<Track[]> {
  for (const base of MIRRORS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      let res: Response;
      try {
        res = await fetch(
          `${base}/api/search/songs?query=${encodeURIComponent(query)}&page=0&limit=${limit}`,
          { signal: ctrl.signal },
        );
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data = await res.json();
      const results = data?.data?.results;
      if (!Array.isArray(results) || results.length === 0) continue;
      const tracks = results
        .filter((s: any) => s?.id)
        .map((s: any) => ({
          id: String(s.id),
          source: "jiosaavn" as const,
          title: String(s.name ?? s.title ?? "Untitled"),
          artist: artistString(s),
          durationSec: Number(s.duration ?? 0) || 0,
          thumbnail: pickImage(s.image),
          streamUrl: bestStream(s),
        }))
        .filter((t: Track) => !!t.streamUrl);
      if (tracks.length > 0) return tracks;
    } catch {
      // Try the next mirror.
    }
  }
  return [];
}

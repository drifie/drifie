// Lockscreen Disc Artwork.
//
// iOS lockscreen / Control Centre / Dynamic Island artwork is a static image
// taken from the web Media Session metadata (WebKit forwards it to the
// system now-playing info). So instead of a spinning disc we render ONE
// static vinyl picture per song, matching the in-app disc (black grooved
// record, the artwork as the round centre label, small centre hole) on the
// song's dominant colour, darkened so lockscreen text stays readable.
//
// 1024x1024, disc = 92% of the width. Rendered once per track (cached), only
// on track change or when the setting changes, never on seek / pause.
import type { Track } from "./types";

const KEY = "drifie:lockDisc";
export const LOCK_DISC_EVENT = "drifie:lockDisc";

export function loadLockDisc(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function saveLockDisc(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(LOCK_DISC_EVENT));
}

const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/** Average colour of the artwork (canvas sample), or null if unreadable. */
function averageColor(img: HTMLImageElement): [number, number, number] | null {
  try {
    const n = 24;
    const c = document.createElement("canvas");
    c.width = n;
    c.height = n;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, n, n);
    const d = ctx.getImageData(0, 0, n, n).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let w = 0;
    for (let i = 0; i < d.length; i += 4) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]);
      const mn = Math.min(d[i], d[i + 1], d[i + 2]);
      // Favour saturated pixels so the tint is the song's colour, not grey.
      const weight = 1 + (mx === 0 ? 0 : (mx - mn) / mx) * 3;
      r += d[i] * weight;
      g += d[i + 1] * weight;
      b += d[i + 2] * weight;
      w += weight;
    }
    return w ? [r / w, g / w, b / w] : null;
  } catch {
    return null;
  }
}

function hashHue(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function render(track: Track, img: HTMLImageElement | null): string | null {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const cx = S / 2;
  const cy = S / 2;
  const R = (S * 0.92) / 2;

  // Background: dominant colour, darkened (keeps lockscreen text readable
  // even for very light artwork) + a soft radial lift behind the disc.
  const avg = (img && averageColor(img)) ?? null;
  const base = avg ?? hslToRgb(hashHue(track.id || track.title), 0.55, 0.4);
  const dark = (k: number) => `rgb(${Math.round(base[0] * k)}, ${Math.round(base[1] * k)}, ${Math.round(base[2] * k)})`;
  const bg = ctx.createRadialGradient(cx, cy * 0.8, 0, cx, cy, S * 0.75);
  bg.addColorStop(0, dark(0.55));
  bg.addColorStop(1, dark(0.28));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Disc body with a soft drop shadow.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = "#030304";
  ctx.fill();
  ctx.restore();

  // Grooves.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = "#0c0c11";
  ctx.lineWidth = 2.2;
  for (let r = R * 0.4; r < R - 2; r += 6.5) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Wide light sweep (same mood as the in-app disc).
  const conic = (ctx as CanvasRenderingContext2D & {
    createConicGradient?: (a: number, x: number, y: number) => CanvasGradient;
  }).createConicGradient;
  if (conic) {
    const sweep = conic.call(ctx, (200 * Math.PI) / 180 - Math.PI / 2, cx, cy);
    sweep.addColorStop(0, "rgba(255,255,255,0)");
    sweep.addColorStop(0.194, "rgba(255,255,255,0.13)");
    sweep.addColorStop(0.417, "rgba(255,255,255,0)");
    sweep.addColorStop(0.5, "rgba(255,255,255,0)");
    sweep.addColorStop(0.694, "rgba(255,255,255,0.045)");
    sweep.addColorStop(0.917, "rgba(255,255,255,0)");
    sweep.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sweep;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  }
  // Two faint label-area rings.
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 2;
  for (const k of [0.68, 0.52]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Centre label: the artwork (or the app placeholder) clipped to a circle.
  const L = R * 0.38;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, L, 0, Math.PI * 2);
  ctx.clip();
  if (img) {
    const scale = Math.max((L * 2) / img.width, (L * 2) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  } else {
    const h = hashHue(track.id || track.title);
    const g = ctx.createLinearGradient(cx - L, cy - L, cx + L, cy + L);
    g.addColorStop(0, `hsl(${h} 72% 56%)`);
    g.addColorStop(1, `hsl(${(h + 310) % 360} 55% 28%)`);
    ctx.fillStyle = g;
    ctx.fillRect(cx - L, cy - L, L * 2, L * 2);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = `bold ${Math.round(L * 0.7)}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♪", cx, cy + L * 0.25);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, L - 5, 0, Math.PI * 2);
  ctx.stroke();

  // Fixed gloss + edge.
  const gloss = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.6, 0, cx - R * 0.4, cy - R * 0.6, R * 0.9);
  gloss.addColorStop(0, "rgba(255,255,255,0.12)");
  gloss.addColorStop(1, "rgba(255,255,255,0)");
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = gloss;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 1, 0, Math.PI * 2);
  ctx.stroke();

  // Centre hole.
  const hole = R * 0.042;
  ctx.beginPath();
  ctx.arc(cx, cy, hole, 0, Math.PI * 2);
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 4;
  ctx.stroke();

  try {
    return c.toDataURL("image/jpeg", 0.9);
  } catch {
    // Tainted canvas (artwork without CORS): caller keeps the normal artwork.
    return null;
  }
}

/** Disc artwork (data URL) for a track; cached per track, async. */
export function discArtwork(track: Track, artworkUrl: string): Promise<string | null> {
  const key = track.id;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const job = (async () => {
    // Let the current frame / playback start first.
    await new Promise((r) => window.setTimeout(r, 60));
    const img = await loadImage(artworkUrl);
    const url = render(track, img);
    if (url) {
      cache.set(key, url);
      // Keep memory small: the last 16 songs.
      if (cache.size > 16) cache.delete(cache.keys().next().value as string);
    }
    pending.delete(key);
    return url;
  })();
  pending.set(key, job);
  return job;
}

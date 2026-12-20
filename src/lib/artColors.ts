// Blurred artwork gradient for the full-screen player: samples the cover on
// a canvas (crossOrigin) and falls back to a deterministic hue pair derived
// from the track id when the image can't be read (no CORS headers / offline).

interface Bucket {
  r: number;
  g: number;
  b: number;
  w: number;
  sat: number;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function gradientCss(c1: string, c2: string, c3: string): string {
  return (
    `radial-gradient(120% 85% at 18% 8%, ${c1} 0%, transparent 62%), ` +
    `radial-gradient(110% 80% at 88% 22%, ${c2} 0%, transparent 58%), ` +
    `radial-gradient(120% 90% at 50% 100%, ${c3} 0%, transparent 70%), ` +
    `linear-gradient(180deg, ${c3} 0%, #0c0d11 100%)`
  );
}

export function fallbackGradient(seed: string): string {
  const h = hashStr(seed || "drifie") % 360;
  return gradientCss(
    `hsl(${h} 72% 56%)`,
    `hsl(${(h + 48) % 360} 68% 44%)`,
    `hsl(${(h + 310) % 360} 55% 28%)`,
  );
}

export function extractArtworkGradient(url: string): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: string | null) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const timer = window.setTimeout(() => done(null), 2500);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const N = 24;
        const cv = document.createElement("canvas");
        cv.width = N;
        cv.height = N;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, N, N);
        const data = ctx.getImageData(0, 0, N, N).data;
        let ar = 0;
        let ag = 0;
        let ab = 0;
        let n = 0;
        const buckets = new Map<number, Bucket>();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (data[i + 3] < 128) continue;
          ar += r;
          ag += g;
          ab += b;
          n++;
          const mx = Math.max(r, g, b);
          const mn = Math.min(r, g, b);
          const sat = mx === 0 ? 0 : (mx - mn) / mx;
          const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
          const cur = buckets.get(key);
          const w = 1 + sat * 2;
          if (cur) {
            cur.r += r * w;
            cur.g += g * w;
            cur.b += b * w;
            cur.w += w;
            cur.sat += sat;
          } else {
            buckets.set(key, { r: r * w, g: g * w, b: b * w, w, sat });
          }
        }
        if (!n) return done(null);
        const toCss = (r: number, g: number, b: number, boost = 0) => {
          const f = (v: number) => Math.round(Math.max(0, Math.min(255, v + boost)));
          return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
        };
        const avg = toCss(ar / n, ag / n, ab / n);
        let best: Bucket | null = null;
        let dark: Bucket | null = null;
        for (const v of buckets.values()) {
          if (best === null || v.sat / v.w > best.sat / best.w) best = v;
          if (
            dark === null ||
            (v.r + v.g + v.b) / v.w < (dark.r + dark.g + dark.b) / dark.w
          ) {
            dark = v;
          }
        }
        const acc = best ? toCss(best.r / best.w, best.g / best.w, best.b / best.w, 10) : avg;
        const deep = dark ? toCss(dark.r / dark.w, dark.g / dark.w, dark.b / dark.w) : avg;
        done(gradientCss(acc, avg, deep));
      } catch {
        done(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    img.src = url;
  });
}

// Liquid Glass tint (iOS 26 "Clear <-> Tinted" setting).
// 0 = clear (content shows through strongly), 100 = tinted (frosted,
// mostly opaque). Drives the --glass-tint CSS variable (0..1) that the
// .lg material in index.css reads, so the whole app updates live.
const KEY = "drifie:glassTint";
export const GLASS_TINT_DEFAULT = 45;

export function loadGlassTint(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    if (localStorage.getItem(KEY) !== null && isFinite(v)) {
      return Math.min(100, Math.max(0, Math.round(v)));
    }
  } catch {
    /* ignore */
  }
  return GLASS_TINT_DEFAULT;
}

export function applyGlassTint(value: number): void {
  document.documentElement.style.setProperty("--glass-tint", String(value / 100));
}

export function saveGlassTint(value: number): void {
  applyGlassTint(value);
  try {
    localStorage.setItem(KEY, String(value));
  } catch {
    /* ignore */
  }
  // Native iOS dock / player read the tint through the bridge (lazy import
  // avoids a glass <-> themes import cycle at module load).
  void import("./themes").then((m) => m.postAppearance());
}

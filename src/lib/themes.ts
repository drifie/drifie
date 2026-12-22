// Colour themes (Profile > Themes). Premium, muted, deep tones only.
//
// Each theme defines its mode (dark / light), background (canvas + gradient),
// accent (play button, active icons, slider), liquid glass tint and lyrics
// highlight. Applied live through CSS variables on <html> (the whole web UI
// reads them) and mirrored to the native iOS dock / player through the
// "appearance" bridge message. "default" keeps Drifie's original look.
import { loadGlassTint } from "./glass";
import { postDock } from "./nativeDock";

const KEY = "drifie:colorTheme";

type RGB = [number, number, number];

export interface ColorTheme {
  id: string;
  name: string;
  mode: "dark" | "light";
  canvas: string;
  accent: string;
  /** Glass tint colour (blended into the glass when tint > 0). */
  tint: string;
  /** Solid background, no accent-tinted gradient (Apple Music black). */
  flat?: boolean;
}

export const THEMES: ColorTheme[] = [
  { id: "applemusic", name: "Apple Music", mode: "dark", canvas: "#000000", accent: "#FA2D48", tint: "#2C2C2E", flat: true },
  { id: "midnight", name: "Midnight", mode: "dark", canvas: "#0B0B0E", accent: "#5E6AD2", tint: "#3A3F6B" },
  { id: "graphite", name: "Graphite", mode: "dark", canvas: "#141518", accent: "#7F8796", tint: "#4A4F59" },
  { id: "navy", name: "Deep Navy", mode: "dark", canvas: "#0A1020", accent: "#4C7DD9", tint: "#22345E" },
  { id: "teal", name: "Ocean Teal", mode: "dark", canvas: "#071716", accent: "#2E9C93", tint: "#1A4A46" },
  { id: "forest", name: "Forest", mode: "dark", canvas: "#0B140F", accent: "#4E9A6A", tint: "#22422F" },
  { id: "olive", name: "Olive", mode: "dark", canvas: "#12130C", accent: "#8C9550", tint: "#3E4226" },
  { id: "burgundy", name: "Burgundy", mode: "dark", canvas: "#160A0D", accent: "#A8475E", tint: "#4E1F2B" },
  { id: "plum", name: "Plum", mode: "dark", canvas: "#140C17", accent: "#8E5BA6", tint: "#3F2849" },
  { id: "mauve", name: "Mauve", mode: "dark", canvas: "#171216", accent: "#A87A98", tint: "#4B3746" },
  { id: "rosegold", name: "Rose Gold", mode: "dark", canvas: "#171113", accent: "#A8706C", tint: "#563D3C" },
  { id: "copper", name: "Copper", mode: "dark", canvas: "#16100C", accent: "#B5733F", tint: "#52341D" },
  { id: "ice", name: "Ice Blue", mode: "dark", canvas: "#0D1318", accent: "#4F86A6", tint: "#2D4A5A" },
  { id: "sand", name: "Sand", mode: "light", canvas: "#F3EDE3", accent: "#9C7A4E", tint: "#D9C7A8" },
  { id: "stone", name: "Stone Grey", mode: "light", canvas: "#ECECEA", accent: "#5F6670", tint: "#C4C6C9" },
];

export const DEFAULT_THEME = "default";

function hex(h: string): RGB {
  const v = h.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
}

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
const trip = (c: RGB) => `${c[0]} ${c[1]} ${c[2]}`;
const css = (c: RGB) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
const toHex = (c: RGB) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");

/** Everything derived from a theme's three base colours. */
export function themePalette(t: ColorTheme) {
  const dark = t.mode === "dark";
  const canvas = hex(t.canvas);
  const accent = hex(t.accent);
  const tint = hex(t.tint);
  const toward = dark ? WHITE : BLACK;
  const surface = dark ? mix(canvas, WHITE, 0.07) : mix(canvas, WHITE, 0.55);
  const fill = dark ? mix(canvas, WHITE, 0.12) : mix(canvas, BLACK, 0.05);
  const fill2 = dark ? mix(canvas, WHITE, 0.17) : mix(canvas, BLACK, 0.09);
  // Text: near-white / near-black with a hint of the theme so it never
  // looks pasted on; secondary text stays above ~4.5:1 on the canvas.
  const ink = dark ? mix(WHITE, accent, 0.04) : mix(BLACK, canvas, 0.12);
  const ink2 = dark ? mix(mix(WHITE, canvas, 0.32), accent, 0.06) : mix(BLACK, canvas, 0.4);
  const ink3 = dark ? mix(WHITE, canvas, 0.45) : mix(BLACK, canvas, 0.47);
  const glyph = dark ? mix(WHITE, canvas, 0.58) : mix(BLACK, canvas, 0.68);
  const accentText = dark ? mix(accent, WHITE, 0.3) : mix(accent, BLACK, 0.18);
  const accentStrong = dark ? mix(accent, WHITE, 0.45) : mix(accent, BLACK, 0.3);
  const lyric = dark ? mix(accent, WHITE, 0.55) : mix(accent, BLACK, 0.25);
  const bgTop = t.flat ? canvas : mix(canvas, accent, dark ? 0.2 : 0.14);
  const bgBottom = t.flat ? canvas : mix(canvas, toward === WHITE ? BLACK : WHITE, dark ? 0.25 : 0.2);
  return { dark, canvas, accent, tint, surface, fill, fill2, ink, ink2, ink3, glyph, accentText, accentStrong, lyric, bgTop, bgBottom };
}

/** CSS variables a colour theme overrides (all removed for the default look). */
const VARS = [
  "--canvas", "--surface", "--fill", "--fill-2", "--text", "--text-2", "--text-3", "--glyph",
  "--accent", "--accent-icon", "--accent-text", "--accent-strong",
  "--brand", "--brand-hover", "--brand-press", "--brand-accent",
  "--spotify-bg", "--spotify-bg-elevated", "--spotify-bg-highlight", "--spotify-bg-press",
  "--spotify-surface", "--spotify-surface-hover", "--spotify-surface-2", "--spotify-surface-3", "--spotify-deco",
  "--ink", "--ink-primary", "--ink-secondary", "--ink-muted", "--ink-tertiary",
  "--glass-bg", "--tab-on", "--tab-off", "--dock-glass-bg", "--theme-bg",
];

export function loadColorTheme(): string {
  try {
    const v = localStorage.getItem(KEY);
    if (v && (v === DEFAULT_THEME || THEMES.some((t) => t.id === v))) return v;
  } catch {
    /* ignore */
  }
  return DEFAULT_THEME;
}

export function getTheme(id: string): ColorTheme | undefined {
  return THEMES.find((t) => t.id === id);
}

/** Mode forced by the active colour theme, or null for the default look. */
export function colorThemeMode(): "dark" | "light" | null {
  return getTheme(loadColorTheme())?.mode ?? null;
}

/** Apply a theme live (CSS variables + native dock) and remember it. */
export function applyColorTheme(id: string, persist = true): void {
  const root = document.documentElement;
  const t = getTheme(id);
  if (persist) {
    try {
      localStorage.setItem(KEY, t ? t.id : DEFAULT_THEME);
    } catch {
      /* ignore */
    }
  }
  if (!t) {
    for (const v of VARS) root.style.removeProperty(v);
    root.classList.remove("has-theme-bg");
    let mode = "light";
    try {
      const saved = localStorage.getItem("drifie:theme");
      mode = saved === "dark" || saved === "light"
        ? saved
        : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {
      /* ignore */
    }
    root.classList.toggle("dark", mode === "dark");
  } else {
    const p = themePalette(t);
    const set = (k: string, v: string) => root.style.setProperty(k, v);
    set("--canvas", trip(p.canvas));
    set("--surface", trip(p.surface));
    set("--fill", trip(p.fill));
    set("--fill-2", trip(p.fill2));
    set("--text", trip(p.ink));
    set("--text-2", trip(p.ink2));
    set("--text-3", trip(p.ink3));
    set("--glyph", trip(p.glyph));
    set("--accent", trip(p.accent));
    set("--accent-icon", trip(p.accentText));
    set("--accent-text", trip(p.accentText));
    set("--accent-strong", trip(p.accentStrong));
    set("--brand", trip(p.accent));
    set("--brand-hover", trip(mix(p.accent, BLACK, 0.1)));
    set("--brand-press", trip(mix(p.accent, BLACK, 0.2)));
    set("--brand-accent", trip(p.accentText));
    set("--spotify-bg", trip(p.canvas));
    set("--spotify-bg-elevated", trip(p.surface));
    set("--spotify-bg-highlight", trip(p.fill));
    set("--spotify-bg-press", trip(p.fill2));
    set("--spotify-surface", trip(p.surface));
    set("--spotify-surface-hover", trip(p.fill));
    set("--spotify-surface-2", trip(p.fill));
    set("--spotify-surface-3", trip(p.fill2));
    set("--spotify-deco", trip(p.fill2));
    set("--ink", trip(p.ink));
    set("--ink-primary", trip(p.ink));
    set("--ink-secondary", trip(p.ink2));
    set("--ink-muted", trip(p.ink3));
    set("--ink-tertiary", trip(p.ink3));
    const glassBase = p.dark ? mix(p.canvas, p.tint, 0.5) : mix(p.surface, p.tint, 0.25);
    set("--glass-bg", `rgba(${glassBase[0]}, ${glassBase[1]}, ${glassBase[2]}, calc(0.45 + var(--glass-tint, 0.45) * 0.38))`);
    set("--dock-glass-bg", `rgba(${glassBase[0]}, ${glassBase[1]}, ${glassBase[2]}, 0.62)`);
    set("--tab-on", css(p.accentText));
    set("--tab-off", css(p.ink3));
    set("--theme-bg", `linear-gradient(180deg, ${css(p.bgTop)} 0%, ${css(p.canvas)} 45%, ${css(p.bgBottom)} 100%)`);
    root.classList.add("has-theme-bg");
    root.classList.toggle("dark", p.dark);
  }
  root.style.backgroundColor = "";
  postAppearance();
  window.dispatchEvent(new Event("drifie:colorTheme"));
}

/** Theme + glass tint -> native iOS dock and player (live, persisted there too). */
export function postAppearance(): void {
  const t = getTheme(loadColorTheme());
  const tintAmount = loadGlassTint() / 100;
  if (!t) {
    postDock({ kind: "appearance", theme: DEFAULT_THEME, isDefault: true, glassTint: tintAmount });
    return;
  }
  const p = themePalette(t);
  postDock({
    kind: "appearance",
    theme: t.id,
    isDefault: false,
    mode: t.mode,
    accent: toHex(p.accent),
    tint: toHex(p.tint),
    lyric: toHex(p.lyric),
    bgTop: toHex(p.bgTop),
    bgBottom: toHex(p.bgBottom),
    glassTint: tintAmount,
  });
}

/** Swatch preview for the picker: background gradient with the accent. */
export function themeSwatch(t: ColorTheme): string {
  const p = themePalette(t);
  return `linear-gradient(135deg, ${css(p.bgTop)} 0%, ${css(p.canvas)} 45%, ${css(p.accent)} 100%)`;
}

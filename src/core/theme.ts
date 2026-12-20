import type { ThemeMode } from "./types";

export const THEME_KEY = "drifie.v3.theme";

export function resolveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "dark";
  }
}

export function applyTheme(mode: ThemeMode, persist = true): "light" | "dark" {
  const resolved = resolveTheme(mode);
  const el = document.documentElement;
  el.dataset.theme = resolved;
  el.dataset.themeMode = mode;
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, mode);
      localStorage.setItem(THEME_KEY + ".resolved", resolved);
    } catch {
      /* ignore */
    }
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolved === "dark" ? "#07070c" : "#f2f2f8");
  return resolved;
}

export function watchSystemTheme(cb: () => void): () => void {
  try {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => cb();
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  } catch {
    return () => {};
  }
}

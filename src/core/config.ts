import { Capacitor } from "@capacitor/core";

const RENDER_BACKEND = "https://jamify-api.onrender.com";

function envValue(key: string): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};
  return String(env[key] ?? "").trim();
}

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function apiBase(): string {
  const raw = envValue("VITE_API_URL");
  if (raw) return raw.replace(/\/+$/, "");
  if (isNative()) return RENDER_BACKEND;
  if (typeof window !== "undefined" && /^https?:/.test(window.location.origin)) {
    return window.location.origin;
  }
  return "http://localhost:3001";
}

export function shareBase(): string {
  const raw = envValue("VITE_PUBLIC_URL");
  if (raw) return raw.replace(/\/+$/, "");
  if (typeof window !== "undefined" && /^https?:/.test(window.location.origin)) {
    return window.location.origin;
  }
  return "";
}

export function jamUrl(roomId: string): string {
  const base = shareBase();
  const code = roomId.toUpperCase();
  return base ? base + "/#/jam/" + code : "jam/" + code;
}

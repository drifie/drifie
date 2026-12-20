import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";

export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function shareContent(payload: SharePayload): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const can = await Share.canShare();
      if (can.value) {
        await Share.share({
          title: payload.title,
          text: payload.text,
          url: payload.url,
          dialogTitle: payload.title,
        });
        return true;
      }
    }
    const nav = navigator as Navigator & { share?: (data: SharePayload) => Promise<void> };
    if (typeof nav.share === "function") {
      await nav.share(payload);
      return true;
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return false;
  }
  const combined = [payload.text, payload.url].filter(Boolean).join(" ");
  return combined ? copyText(combined) : false;
}

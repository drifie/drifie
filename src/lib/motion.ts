import React from "react";

// SwiftUI-style springs, sampled into CSS linear() easing curves so the
// web layer inside the Capacitor WebView animates with the same physics
// as .spring(response:dampingFraction:).
//
//   morph: response 0.45, dampingFraction 0.82  (dock expand / collapse)
//   press: response 0.30, dampingFraction 0.60  (button press + release)
export function springEasing(
  response: number,
  damping: number,
  settle = 1.6,
  samples = 48,
): string {
  const w0 = (2 * Math.PI) / response;
  const wd = w0 * Math.sqrt(Math.max(0.0001, 1 - damping * damping));
  const T = response * settle;
  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * T;
    let x: number;
    if (damping < 1) {
      x =
        1 -
        Math.exp(-damping * w0 * t) *
          (Math.cos(wd * t) + ((damping * w0) / wd) * Math.sin(wd * t));
    } else {
      x = 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    }
    if (i === 0) x = 0;
    if (i === samples) x = 1;
    pts.push(x === 0 || x === 1 ? String(x) : x.toFixed(4));
  }
  return `linear(${pts.join(", ")})`;
}

// Settle durations (ms) matching the sampled curves above.
export const MORPH_SPRING_MS = 700; // 0.45 * 1.6 = 0.72s (clamped to 0.7s)
export const PRESS_SPRING_MS = 600; // 0.30 * 2.0 = 0.60s
export const ART_SPRING_MS = 600; // 0.40 * 1.5 = 0.60s
const MORPH_FALLBACK = "cubic-bezier(0.32, 0.72, 0, 1)";
const PRESS_FALLBACK = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const ART_FALLBACK = "cubic-bezier(0.34, 1.4, 0.64, 1)";

let cachedMorph: string | null = null;
let cachedPress: string | null = null;
let cachedArt: string | null = null;

function supportsLinear(): boolean {
  try {
    return (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("transition-timing-function", "linear(0, 1)")
    );
  } catch {
    return false;
  }
}

export function morphEasing(): string {
  if (!cachedMorph) {
    cachedMorph = supportsLinear() ? springEasing(0.45, 0.82, 1.56) : MORPH_FALLBACK;
  }
  return cachedMorph;
}

export function pressEasing(): string {
  if (!cachedPress) {
    cachedPress = supportsLinear() ? springEasing(0.3, 0.6, 2.0) : PRESS_FALLBACK;
  }
  return cachedPress;
}

export function artEasing(): string {
  if (!cachedArt) {
    cachedArt = supportsLinear() ? springEasing(0.4, 0.7, 1.5) : ART_FALLBACK;
  }
  return cachedArt;
}

/** Publish the spring curves as CSS custom properties on <html>. */
export function installSpringVars(): void {
  try {
    const root = document.documentElement.style;
    root.setProperty("--spring-morph", morphEasing());
    root.setProperty("--spring-press", pressEasing());
    root.setProperty("--spring-art", artEasing());
    root.setProperty("--spring-morph-ms", `${MORPH_SPRING_MS}ms`);
    root.setProperty("--spring-press-ms", `${PRESS_SPRING_MS}ms`);
    root.setProperty("--spring-art-ms", `${ART_SPRING_MS}ms`);
  } catch {
    /* ignore */
  }
}

/** Light impact haptic: native WKWebView bridge on iOS, vibrate elsewhere. */
export function hapticLight(style: "light" | "medium" | "soft" | "selection" = "light"): void {
  try {
    const w = window as any;
    if (w.webkit?.messageHandlers?.drifieHaptic) {
      w.webkit.messageHandlers.drifieHaptic.postMessage(style);
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(8);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Press feedback: scales the element to 0.92 while held and springs back to
 * 1.0 on release (CSS `.sp` + `[data-pressed="true"]`), with a light haptic.
 */
export function pressProps(): {
  onPointerDown: React.PointerEventHandler<HTMLElement>;
  onPointerUp: React.PointerEventHandler<HTMLElement>;
  onPointerCancel: React.PointerEventHandler<HTMLElement>;
  onPointerLeave: React.PointerEventHandler<HTMLElement>;
} {
  const end = (e: React.PointerEvent<HTMLElement>) => {
    try {
      e.currentTarget.removeAttribute("data-pressed");
    } catch {
      /* ignore */
    }
  };
  return {
    onPointerDown: (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      try {
        e.currentTarget.setAttribute("data-pressed", "true");
      } catch {
        /* ignore */
      }
      hapticLight("light");
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: end,
  };
}

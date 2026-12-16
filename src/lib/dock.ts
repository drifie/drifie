import { create } from "zustand";

// Bottom dock minimise state (iOS 26 tab bar collapse on scroll).
// Kept in its own tiny store so toggling it re-renders only the tab bar
// and mini player - not AppShell and the whole page (that re-render was
// a source of jank on Android while scrolling).
interface DockState {
  min: boolean;
  setMin: (v: boolean) => void;
  // Whole dock slides away (e.g. while the full-screen search is open).
  hidden: boolean;
  setHidden: (v: boolean) => void;
}
export const useDock = create<DockState>((set, get) => ({
  min: false,
  setMin: (v) => {
    if (get().min !== v) set({ min: v });
  },
  hidden: false,
  setHidden: (v) => {
    if (get().hidden !== v) set({ hidden: v });
  },
}));

export const IS_ANDROID =
  typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Animate a glass background layer from its old rect to its new one
 * WITHOUT scaling it. (A non-uniform scale bent the rounded ends into an
 * oval mid-animation - the "weird oval" on Android.) The layer is
 * temporarily stretched over the union of both rects and its visible
 * window is animated with clip-path inset(... round r), so every frame
 * is a true capsule. On Android the backdrop blur is off while moving.
 */
export function flipFrom(
  el: HTMLElement | null,
  from: DOMRect | null,
  duration = 440,
  radius = 9999,
): boolean {
  if (!el || !from || reducedMotion()) return false;
  const to = el.getBoundingClientRect();
  const parent = el.parentElement;
  if (!parent || to.width < 1 || to.height < 1) return false;
  if (
    Math.abs(from.left - to.left) < 0.5 &&
    Math.abs(from.top - to.top) < 0.5 &&
    Math.abs(from.width - to.width) < 0.5 &&
    Math.abs(from.height - to.height) < 0.5
  ) {
    return false;
  }
  const p = parent.getBoundingClientRect();
  const u = {
    left: Math.min(from.left, to.left),
    top: Math.min(from.top, to.top),
    right: Math.max(from.right, to.right),
    bottom: Math.max(from.bottom, to.bottom),
  };
  const prev = el.getAttribute("style");
  Object.assign(el.style, {
    inset: "auto",
    left: `${u.left - p.left}px`,
    top: `${u.top - p.top}px`,
    width: `${u.right - u.left}px`,
    height: `${u.bottom - u.top}px`,
  });
  const box = (r: DOMRect) =>
    `inset(${r.top - u.top}px ${u.right - r.right}px ${u.bottom - r.bottom}px ${r.left - u.left}px round ${radius}px)`;
  if (IS_ANDROID) el.classList.add("lg-moving");
  const anim = el.animate([{ clipPath: box(from) }, { clipPath: box(to) }], {
    duration,
    easing: EASE,
  });
  const done = () => {
    el.classList.remove("lg-moving");
    if (prev === null) el.removeAttribute("style");
    else el.setAttribute("style", prev);
  };
  anim.onfinish = done;
  anim.oncancel = done;
  return true;
}

/** Fade + slight rise for content that snapped to a new spot. */
export function fadeIn(els: Element[], delay = 90, duration = 260): void {
  if (reducedMotion()) return;
  for (const e of els) {
    (e as HTMLElement).animate(
      [
        { opacity: 0, transform: "scale(0.96)" },
        { opacity: 1, transform: "none" },
      ],
      { duration, delay, easing: EASE, fill: "backwards" },
    );
  }
}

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
 * FLIP a glass background layer: the layout has already snapped to its
 * new size/position; animate the layer from its old rect to the new one
 * with transform only (compositor, 60fps). On Android the backdrop blur
 * is switched off while moving (re-blurring a moving layer every frame
 * is what drops frames there) and restored when it lands.
 */
export function flipFrom(el: HTMLElement | null, from: DOMRect | null, duration = 440): boolean {
  if (!el || !from || reducedMotion()) return false;
  const to = el.getBoundingClientRect();
  if (to.width < 1 || to.height < 1) return false;
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return false;
  if (IS_ANDROID) el.classList.add("lg-moving");
  const anim = el.animate(
    [
      { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
      { transformOrigin: "0 0", transform: "none" },
    ],
    { duration, easing: EASE },
  );
  const done = () => el.classList.remove("lg-moving");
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

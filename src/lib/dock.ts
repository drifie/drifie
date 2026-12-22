import React from "react";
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
  // A track is loaded, so the mini-player pill is part of the dock.
  hasTrack: boolean;
  setHasTrack: (v: boolean) => void;
  // The native SwiftUI dock is active on this WKWebView (iOS phone layout):
  // hide the web dock and mirror its state to Swift.
  native: boolean;
  setNative: (v: boolean) => void;
  // Open sheets (playlist, song menu...). While > 0 the native dock, mini
  // player included, steps aside so it never covers a sheet's buttons.
  modal: number;
  pushModal: () => void;
  popModal: () => void;
  // iOS 26 shell draws the pinned search bar natively (same Liquid Glass
  // as the tab bar); the web field then fades out where it pins.
  nativeSearch: boolean;
  setNativeSearch: (v: boolean) => void;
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
  hasTrack: false,
  setHasTrack: (v) => {
    if (get().hasTrack !== v) set({ hasTrack: v });
  },
  native: false,
  setNative: (v) => {
    if (get().native !== v) set({ native: v });
  },
  modal: 0,
  pushModal: () => set({ modal: get().modal + 1 }),
  popModal: () => set({ modal: Math.max(0, get().modal - 1) }),
  nativeSearch: false,
  setNativeSearch: (v) => {
    if (get().nativeSearch !== v) set({ nativeSearch: v });
  },
}));

/** Hide the whole dock while the calling sheet is mounted. */
export function useModalDock(): void {
  React.useEffect(() => {
    useDock.getState().pushModal();
    return () => useDock.getState().popModal();
  }, []);
}

export const IS_ANDROID =
  typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

// iOS-style spring: quick start, tiny overshoot, soft settle.
const EASE = "cubic-bezier(0.32, 1.22, 0.42, 1)";
export const DOCK_SPRING = EASE;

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
  // The REAL glass layer is never touched again. The flight runs on a
  // throwaway clone positioned over the union rect, clipped with
  // inset(... round r) so every frame is a true capsule, while the
  // real layer sits invisible underneath and fades in at the end.
  // The old approach stretched the real layer itself, and any flight
  // cancelled mid-way (fast scroll, re-render, WebView dropping the
  // finish event) left that stretched box stuck on screen.
  const p = parent.getBoundingClientRect();
  const u = {
    left: Math.min(from.left, to.left),
    top: Math.min(from.top, to.top),
    right: Math.max(from.right, to.right),
    bottom: Math.max(from.bottom, to.bottom),
  };
  // Finish any previous flight properly first (restores the real layer).
  // Just deleting its ghost left the real layer stuck hidden.
  (el as any).__flipDone?.();
  parent.querySelectorAll("[data-flip-ghost]").forEach((g) => g.remove());

  // The ghost MUST NOT join the parent's flex/grid row: as a flex item
  // it stole the pill's width and shrank the whole bar. It lives in
  // its own absolutely-positioned wrapper instead.
  const wrap = document.createElement("div");
  wrap.setAttribute("data-flip-ghost", "");
  wrap.setAttribute("aria-hidden", "true");
  Object.assign(wrap.style, {
    position: "absolute",
    inset: "0",
    overflow: "visible",
    pointerEvents: "none",
    // BEHIND the bar's content (the parent is an isolated stacking
    // context): at z 5 the ghost covered the song pill / tabs and the
    // bar looked blank while scrolling back up.
    zIndex: "-1",
  });
  const ghost = el.cloneNode(false) as HTMLElement;
  ghost.removeAttribute("id");
  Object.assign(ghost.style, {
    position: "absolute",
    inset: "auto",
    margin: "0",
    left: `${u.left - p.left}px`,
    top: `${u.top - p.top}px`,
    width: `${u.right - u.left}px`,
    height: `${u.bottom - u.top}px`,
    pointerEvents: "none",
  });
  if (IS_ANDROID) ghost.classList.add("lg-moving");
  wrap.appendChild(ghost);
  parent.appendChild(wrap);

  // Hide the real layer behind the ghost for the flight.
  el.style.visibility = "hidden";

  const box = (r: DOMRect) =>
    `inset(${r.top - u.top}px ${u.right - r.right}px ${u.bottom - r.bottom}px ${r.left - u.left}px round ${radius}px)`;
  const anim = ghost.animate([{ clipPath: box(from) }, { clipPath: box(to) }], {
    duration,
    easing: EASE,
  });
  let settled = false;
  const done = () => {
    if (settled) return;
    settled = true;
    el.style.visibility = "";
    wrap.remove();
    if ((el as any).__flipDone === done) (el as any).__flipDone = undefined;
  };
  (el as any).__flipDone = done;
  anim.onfinish = done;
  anim.oncancel = done;
  // Belt and braces: even if neither event ever fires, the ghost must
  // not outlive the flight window.
  window.setTimeout(done, duration + 150);
  return true;
}

/**
 * Apple Music-style move: elements that snapped to a new spot glide from
 * where they were (translate only - compositor, no text distortion).
 * Elements that were hidden before simply fade in.
 */
export function slideFrom(els: HTMLElement[], before: DOMRect[], duration = 460): void {
  if (reducedMotion()) return;
  els.forEach((e, i) => {
    const b = before[i];
    const a = e.getBoundingClientRect();
    if (!a.width) return; // hidden now
    if (!b || !b.width) {
      e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, easing: EASE, fill: "backwards" });
      return;
    }
    const dx = b.left - a.left;
    const dy = b.top - a.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    e.animate(
      [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "none" }],
      { duration, easing: EASE },
    );
  });
}

/**
 * Snapshot elements that are about to disappear (display:none on the
 * next render) and fade + shrink the snapshots toward `towardX` (a
 * viewport x), so tabs dissolve into the pill instead of vanishing in
 * one frame. Snapshots are fixed-position clones: no layout cost.
 */
export function ghostOut(els: HTMLElement[], towardX: number, duration = 260): void {
  if (reducedMotion()) return;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const g = el.cloneNode(true) as HTMLElement;
    g.removeAttribute("href");
    g.setAttribute("aria-hidden", "true");
    Object.assign(g.style, {
      position: "fixed",
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      margin: "0",
      zIndex: "46",
      pointerEvents: "none",
      display: "flex",
    });
    document.body.appendChild(g);
    const dx = (towardX - (r.left + r.width / 2)) * 0.35;
    const a = g.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `translate3d(${dx}px, 0, 0) scale(0.6)` },
      ],
      { duration, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" },
    );
    const kill = () => g.remove();
    a.onfinish = kill;
    a.oncancel = kill;
    window.setTimeout(kill, duration + 120);
  }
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

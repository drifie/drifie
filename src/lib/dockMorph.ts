import { MORPH_SPRING_MS, morphEasing } from "./motion";

// Apple Music style dock morph (expanded <-> collapsed) driven by FLIP.
//
// React owns the layout (data-min / data-track on .dock-wrap). Before the
// state flips we snapshot the rects of every glass piece and content block;
// after React commits we snapshot again and fly throwaway glass "ghosts"
// between the old and new rects with clip-path (so every frame is a true
// capsule, never a stretched oval). Content glides with transforms. One
// spring (response 0.45, dampingFraction 0.82) moves all pieces together.

type DockState = { min: boolean; hasTrack: boolean };

interface SnapItem {
  el: HTMLElement;
  rect: DOMRect;
}
export type DockSnap = Record<string, SnapItem | null>;

const SELECTORS: Record<string, string> = {
  mp: ".mini-player",
  mpBg: ".mini-player .mp-bg",
  mpArt: ".mini-player .mp-in .mp-art",
  mpInfo: ".mini-player .mp-in .mp-info",
  mpPlay: ".mini-player .mp-play",
  mpNext: ".mini-player .mp-next",
  tabs: ".tabbar",
  tabsBg: ".tabbar .tab-bg",
  highlight: ".tabbar .tab-highlight",
  tab0: '.tab-item[data-tab="0"]',
  tab1: '.tab-item[data-tab="1"]',
  tab2: '.tab-item[data-tab="2"]',
  tab3: '.tab-item[data-tab="3"]',
  ico0: '.tab-item[data-tab="0"] .tab-ico',
  ico1: '.tab-item[data-tab="1"] .tab-ico',
  ico2: '.tab-item[data-tab="2"] .tab-ico',
  ico3: '.tab-item[data-tab="3"] .tab-ico',
  lab0: '.tab-item[data-tab="0"] .tab-label',
  lab1: '.tab-item[data-tab="1"] .tab-label',
  lab2: '.tab-item[data-tab="2"] .tab-label',
  lab3: '.tab-item[data-tab="3"] .tab-label',
  homeCircle: ".dock-circle-home",
  homeBg: ".dock-circle-home .circle-bg",
  homeIco: ".dock-circle-home .circle-ico",
  searchCircle: ".dock-circle-search",
  searchBg: ".dock-circle-search .circle-bg",
  searchIco: ".dock-circle-search .circle-ico",
};

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Snapshot the visible dock pieces inside the wrap. */
export function snapshotDock(wrap: HTMLElement): DockSnap {
  const out: DockSnap = {};
  for (const key of Object.keys(SELECTORS)) {
    const el = wrap.querySelector(SELECTORS[key]) as HTMLElement | null;
    if (!el) {
      out[key] = null;
      continue;
    }
    const r = el.getBoundingClientRect();
    out[key] = r.width > 0.5 && r.height > 0.5 ? { el, rect: r } : null;
  }
  return out;
}

interface Union {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function clipBox(r: DOMRect, u: Union, radius: number): string {
  return `inset(${r.top - u.top}px ${u.right - r.right}px ${u.bottom - r.bottom}px ${r.left - u.left}px round ${radius}px)`;
}

/**
 * Fly a glass ghost (clone of `source`, which carries the .dock-glass look)
 * from `from` to `to` by animating clip-path inset. The real source is
 * hidden for the duration of the flight (when hideReal is true).
 */
function flight(
  source: HTMLElement | null,
  from: DOMRect,
  to: DOMRect,
  ms: number,
  easing: string,
  opts: { fadeOut?: boolean; hideReal?: boolean; delay?: number } = {},
): void {
  if (!source || reducedMotion()) return;
  const u: Union = {
    left: Math.min(from.left, to.left),
    top: Math.min(from.top, to.top),
    right: Math.max(from.right, to.right),
    bottom: Math.max(from.bottom, to.bottom),
  };
  const w = u.right - u.left;
  const h = u.bottom - u.top;
  if (w < 1 || h < 1) return;
  const wrap = document.createElement("div");
  wrap.setAttribute("data-dock-ghost", "");
  wrap.setAttribute("aria-hidden", "true");
  Object.assign(wrap.style, {
    position: "fixed",
    left: `${u.left}px`,
    top: `${u.top}px`,
    width: `${w}px`,
    height: `${h}px`,
    pointerEvents: "none",
    zIndex: "58",
    overflow: "visible",
  } as Partial<CSSStyleDeclaration>);
  const ghost = source.cloneNode(false) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.removeAttribute("aria-hidden");
  Object.assign(ghost.style, {
    position: "absolute",
    inset: "auto",
    margin: "0",
    left: "0",
    top: "0",
    width: `${w}px`,
    height: `${h}px`,
    borderRadius: "0",
    pointerEvents: "none",
    visibility: "visible",
    opacity: "1",
    transform: "none",
    boxShadow: "none",
    zIndex: "1",
  } as Partial<CSSStyleDeclaration>);
  wrap.appendChild(ghost);
  document.body.appendChild(wrap);
  const hide = opts.hideReal !== false;
  if (hide) source.style.visibility = "hidden";
  const fromR = Math.min(from.width, from.height) / 2;
  const toR = Math.min(to.width, to.height) / 2;
  const delay = opts.delay ?? 0;
  const frames: Keyframe[] = opts.fadeOut
    ? [
        { clipPath: clipBox(from, u, fromR), opacity: 1 },
        { clipPath: clipBox(to, u, toR), opacity: 0 },
      ]
    : [
        { clipPath: clipBox(from, u, fromR), opacity: 1 },
        { clipPath: clipBox(to, u, toR), opacity: 1 },
      ];
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    wrap.remove();
    if (hide) source.style.visibility = "";
  };
  try {
    const anim = ghost.animate(frames, { duration: ms, delay, easing, fill: "both" });
    anim.onfinish = finish;
    anim.oncancel = finish;
  } catch {
    finish();
    return;
  }
  window.setTimeout(finish, ms + delay + 250);
}

/** Clone an element at a fixed rect and fade / move it out. */
function fadeClone(
  el: HTMLElement | null,
  rect: DOMRect | null,
  ms: number,
  easing: string,
  opts: { scale?: number; dx?: number; dy?: number; delay?: number; toOpacity?: number } = {},
): void {
  if (!el || !rect || rect.width < 1 || reducedMotion()) return;
  const g = el.cloneNode(true) as HTMLElement;
  g.removeAttribute("id");
  g.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  g.setAttribute("aria-hidden", "true");
  Object.assign(g.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
    zIndex: "59",
    pointerEvents: "none",
    transformOrigin: "center",
    opacity: "1",
    visibility: "visible",
  } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(g);
  const sc = opts.scale ?? 0.94;
  const delay = opts.delay ?? 0;
  let anim: Animation;
  try {
    anim = g.animate(
      [
        { opacity: 1, transform: "none" },
        {
          opacity: opts.toOpacity ?? 0,
          transform: `translate3d(${opts.dx ?? 0}px, ${opts.dy ?? 0}px, 0) scale(${sc})`,
        },
      ],
      { duration: ms, delay, easing, fill: "both" },
    );
  } catch {
    g.remove();
    return;
  }
  const kill = () => g.remove();
  anim.onfinish = kill;
  anim.oncancel = kill;
  window.setTimeout(kill, ms + delay + 200);
}

/** Glide an element from its old rect (translate only) to its new spot. */
function slideEl(
  el: HTMLElement | null,
  from: DOMRect | null | undefined,
  ms: number,
  easing: string,
  fadeIn = false,
): void {
  if (!el || !from || reducedMotion()) return;
  const to = el.getBoundingClientRect();
  if (to.width < 1 || to.height < 1) return;
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (!fadeIn && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
  const a: Keyframe = { transform: `translate3d(${dx}px, ${dy}px, 0)` };
  const b: Keyframe = { transform: "none" };
  if (fadeIn) {
    (a as { opacity?: number }).opacity = 0.15;
    (b as { opacity?: number }).opacity = 1;
  }
  try {
    el.animate([a, b], { duration: ms, easing, fill: "backwards" });
  } catch {
    /* ignore */
  }
}

/** Fade + rise an element in (for pieces that were not on screen before). */
function appear(
  el: HTMLElement | null,
  ms: number,
  delay: number,
  easing: string,
  dy = 8,
  scale = 1,
): void {
  if (!el || reducedMotion()) return;
  try {
    el.animate(
      [
        { opacity: 0, transform: `translate3d(0, ${dy}px, 0) scale(${scale})` },
        { opacity: 1, transform: "none" },
      ],
      { duration: ms, delay, easing, fill: "backwards" },
    );
  } catch {
    /* ignore */
  }
}

/** Clone an element that is about to disappear and fade / move it away. */
function vanish(
  el: HTMLElement | null,
  rect: DOMRect | null | undefined,
  ms: number,
  easing: string,
  dx = 0,
  dy = 0,
  scale = 0.9,
): void {
  if (!el || !rect || rect.width < 1 || reducedMotion()) return;
  fadeClone(el, rect, ms, easing, { dx, dy, scale, toOpacity: 0 });
}

/** Run the dock morph between two snapshots. */
export function morphDock(
  wrap: HTMLElement,
  before: DockSnap,
  after: DockSnap,
  prev: DockState,
  next: DockState,
): void {
  if (reducedMotion()) return;
  const ease = morphEasing();
  const ms = MORPH_SPRING_MS;
  const q = (s: string) => wrap.querySelector(s) as HTMLElement | null;

  const mp = q(".mini-player");
  const tabs = q(".tabbar");
  const mpBg = q(".mini-player .mp-bg");
  const tabsBg = q(".tabbar .tab-bg");
  const highlight = q(".tabbar .tab-highlight");
  const homeBg = q(".dock-circle-home .circle-bg");
  const searchBg = q(".dock-circle-search .circle-bg");
  const homeIco = q(".dock-circle-home .circle-ico");
  const searchIco = q(".dock-circle-search .circle-ico");
  const mpNext = q(".mini-player .mp-next");
  const mpKids: [HTMLElement | null, string][] = [
    [q(".mini-player .mp-in .mp-art"), "mpArt"],
    [q(".mini-player .mp-in .mp-info"), "mpInfo"],
    [q(".mini-player .mp-play"), "mpPlay"],
  ];
  const slideMpKids = () => {
    for (const [el, key] of mpKids) slideEl(el, before[key]?.rect ?? null, ms, ease);
  };

  const wasMin = prev.min;
  const isMin = next.min;
  const wasTrack = prev.hasTrack;
  const isTrack = next.hasTrack;

  // ---- Track appears / disappears ---------------------------------------
  if (!wasTrack && isTrack) {
    if (isMin) {
      // Collapsed without track -> circles + compact mini player.
      if (before.tabs) fadeClone(before.tabs.el, before.tabs.rect, 300, ease, { scale: 0.94 });
      const fromHome = before.tab0?.rect ?? before.tabs?.rect;
      const fromSearch = before.tab1?.rect ?? before.tabs?.rect;
      if (after.homeCircle && fromHome) flight(homeBg, fromHome, after.homeCircle.rect, ms, ease);
      if (after.searchCircle && fromSearch) flight(searchBg, fromSearch, after.searchCircle.rect, ms, ease);
      slideEl(homeIco, before.ico0?.rect ?? null, ms, ease, true);
      slideEl(searchIco, before.ico1?.rect ?? null, ms, ease, true);
      appear(mp, 520, 80, ease, 8, 1);
    } else {
      // Expanded: the mini-player pill slides in above the tab bar.
      appear(mp, 480, 0, ease, 12, 1);
    }
    return;
  }
  if (wasTrack && !isTrack) {
    if (wasMin) {
      // Collapsed with track -> compact tab pill.
      vanish(before.mp?.el ?? null, before.mp?.rect, 280, ease, 0, 10, 0.94);
      vanish(before.homeCircle?.el ?? null, before.homeCircle?.rect, 240, ease, -6, 0, 0.8);
      vanish(before.searchCircle?.el ?? null, before.searchCircle?.rect, 240, ease, 6, 0, 0.8);
      if (tabs) {
        try {
          tabs.animate(
            [
              { opacity: 0, transform: "translate3d(0, 6px, 0) scale(0.96)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 420, delay: 80, easing: ease, fill: "backwards" },
          );
        } catch {
          /* ignore */
        }
      }
    } else {
      vanish(before.mp?.el ?? null, before.mp?.rect, 300, ease, 0, 10, 0.96);
    }
    return;
  }

  // ---- Collapse / expand (track state unchanged) -------------------------
  if (wasMin === isMin) return;

  if (isTrack) {
    if (!wasMin && isMin) {
      // Expanded (mini pill + tab pill) -> collapsed (home + compact + search)
      if (before.mp && after.mp) {
        flight(mpBg, before.mp.rect, after.mp.rect, ms, ease);
        slideMpKids();
        if (before.mpNext && !after.mpNext) vanish(mpNext, before.mpNext.rect, 280, ease, 10, 0, 0.8);
      }
      if (before.tabs) fadeClone(before.tabs.el, before.tabs.rect, 320, ease, { scale: 0.94 });
      const fromHome = before.tab0?.rect ?? before.tabs?.rect;
      const fromSearch = before.tab1?.rect ?? before.tabs?.rect;
      if (after.homeCircle && fromHome) flight(homeBg, fromHome, after.homeCircle.rect, ms, ease);
      if (after.searchCircle && fromSearch) flight(searchBg, fromSearch, after.searchCircle.rect, ms, ease);
      slideEl(homeIco, before.ico0?.rect ?? null, ms, ease, true);
      slideEl(searchIco, before.ico1?.rect ?? null, ms, ease, true);
    } else if (wasMin && !isMin) {
      // Collapsed -> expanded
      if (before.mp && after.mp) {
        flight(mpBg, before.mp.rect, after.mp.rect, ms, ease);
        slideMpKids();
        if (after.mpNext && !before.mpNext) appear(mpNext, 300, 200, ease, 0, 0.8);
      }
      const toHome = after.tab0?.rect ?? after.tabs?.rect;
      const toSearch = after.tab1?.rect ?? after.tabs?.rect;
      if (before.homeCircle && toHome) flight(homeBg, before.homeCircle.rect, toHome, ms, ease);
      if (before.searchCircle && toSearch) flight(searchBg, before.searchCircle.rect, toSearch, ms, ease);
      slideEl(q('.tab-item[data-tab="0"] .tab-ico'), before.homeIco?.rect ?? null, ms, ease, true);
      slideEl(q('.tab-item[data-tab="1"] .tab-ico'), before.searchIco?.rect ?? null, ms, ease, true);
      if (tabs) {
        try {
          tabs.animate(
            [
              { opacity: 0, transform: "translate3d(0, 6px, 0)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 420, delay: 70, easing: ease, fill: "backwards" },
          );
        } catch {
          /* ignore */
        }
      }
    }
    return;
  }

  // No track: the tab pill shrinks to an icon-only compact pill and back.
  if (!before.tabs || !after.tabs) return;
  if (!wasMin && isMin) {
    flight(tabsBg, before.tabs.rect, after.tabs.rect, ms, ease);
    if (highlight) {
      highlight.style.visibility = "hidden";
      window.setTimeout(() => {
        highlight.style.visibility = "";
      }, ms);
    }
    for (let i = 0; i < 4; i++) {
      slideEl(q(`.tab-item[data-tab="${i}"] .tab-ico`), before[`ico${i}`]?.rect ?? null, ms, ease);
      const lab = before[`lab${i}`];
      if (lab) fadeClone(lab.el, lab.rect, 200, ease, { scale: 0.6 });
    }
  } else {
    flight(tabsBg, before.tabs.rect, after.tabs.rect, ms, ease);
    if (highlight) {
      try {
        highlight.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 260,
          delay: 160,
          easing: ease,
          fill: "backwards",
        });
      } catch {
        /* ignore */
      }
    }
    for (let i = 0; i < 4; i++) {
      slideEl(q(`.tab-item[data-tab="${i}"] .tab-ico`), before[`ico${i}`]?.rect ?? null, ms, ease);
      const lab = q(`.tab-item[data-tab="${i}"] .tab-label`);
      if (lab) {
        try {
          lab.animate(
            [
              { opacity: 0, transform: "translate3d(0, 4px, 0) scale(0.8)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 300, delay: 180, easing: ease, fill: "backwards" },
          );
        } catch {
          /* ignore */
        }
      }
    }
  }
}

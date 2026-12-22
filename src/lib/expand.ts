// Card expansion (Family-app style) for Library albums / playlists.
//
// A tile marks itself with data-expand-id="<id>" (the card that grows) and
// optionally data-expand-cover (the artwork that flies). The destination page
// marks its big artwork with data-expand-hero. Tapping a tile calls
// startExpand(id) right before navigating; NavStack picks the origin up with
// takeExpand() and grows the new page out of the tile instead of sliding it.

export interface ExpandTarget {
  card: HTMLElement;
  cover: HTMLElement | null;
  radius: number;
}

export interface ExpandOrigin {
  id: string;
  card: DOMRect;
  cover: HTMLElement | null;
  radius: number;
  t: number;
}

let pending: ExpandOrigin | null = null;

export function findExpandTarget(root: ParentNode, id: string): ExpandTarget | null {
  const card = root.querySelector<HTMLElement>(`[data-expand-id="${CSS.escape(id)}"]`);
  if (!card) return null;
  const cover = card.matches("[data-expand-cover]") ? card : card.querySelector<HTMLElement>("[data-expand-cover]");
  const radius = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 12;
  return { card, cover, radius };
}

export function startExpand(id: string) {
  const page = document.querySelector('.nav-page:not([aria-hidden="true"])');
  const t = page ? findExpandTarget(page, id) : null;
  pending = t ? { id, card: t.card.getBoundingClientRect(), cover: t.cover, radius: t.radius, t: performance.now() } : null;
}

export function takeExpand(): ExpandOrigin | null {
  const p = pending;
  pending = null;
  return p && performance.now() - p.t < 1000 ? p : null;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Drives one page between "folded into the card" (p = 0) and "full screen"
 * (p = 1). The page is scaled to the card's width and clipped to the card's
 * height around its artwork, so the card visibly grows into the page (no
 * fades). The tile artwork flies to the page artwork as a clone on top.
 * `base` = the page's own vertical offset at p = 1 (frozen scroll).
 */
export function expandController(
  page: HTMLElement,
  base: number,
  cardRect: DOMRect,
  radius: number,
  cover: HTMLElement | null,
  shade: HTMLElement | undefined,
  shadeMax: number,
) {
  page.style.clipPath = "";
  page.style.transform = base ? `translate3d(0,${base}px,0)` : "";
  const R = page.getBoundingClientRect();
  const W = R.width;
  if (!W || !cardRect.width || !cardRect.height) {
    page.style.transform = "";
    return null;
  }
  const F = R.top; // page top on screen at p = 1
  const Ox = R.left;
  const Oy = F - base; // untransformed origin
  const boxH = page.offsetHeight;
  const VH = window.innerHeight;
  const card: Rect = { x: cardRect.left, y: cardRect.top, w: cardRect.width, h: cardRect.height };
  const full: Rect = { x: Ox, y: 0, w: W, h: VH };

  const hero = page.querySelector<HTMLElement>("[data-expand-hero]");
  const heroBox = hero?.getBoundingClientRect();
  const s0 = card.w / W;
  const clipH0 = card.h / s0;
  const heroCy = heroBox ? heroBox.top + heroBox.height / 2 - F : clipH0 / 2;
  const cy0 = Math.max(-F, heroCy - clipH0 / 2);

  // Flying artwork.
  let clone: HTMLElement | null = null;
  let from: Rect | null = null;
  let to: Rect | null = null;
  let fromR = 0;
  let toR = 0;
  if (cover && hero && heroBox && heroBox.width) {
    const c = cover.getBoundingClientRect();
    from = { x: c.left, y: c.top, w: c.width, h: c.height };
    to = { x: heroBox.left, y: heroBox.top, w: heroBox.width, h: heroBox.height };
    fromR = parseFloat(getComputedStyle(cover).borderTopLeftRadius) || 0;
    toR = parseFloat(getComputedStyle(hero).borderTopLeftRadius) || 0;
    clone = cover.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("img").forEach((i) => i.removeAttribute("loading"));
    clone.removeAttribute("data-expand-id");
    Object.assign(clone.style, {
      position: "fixed",
      left: `${from.x}px`,
      top: `${from.y}px`,
      width: `${from.w}px`,
      height: `${from.h}px`,
      margin: "0",
      zIndex: "60",
      overflow: "hidden",
      pointerEvents: "none",
      transformOrigin: "0 0",
      willChange: "transform",
      visibility: "visible",
    } as CSSStyleDeclaration);
    document.body.appendChild(clone);
    cover.style.visibility = "hidden";
    hero.style.visibility = "hidden";
  }

  page.style.transformOrigin = "0 0";
  page.style.willChange = "transform, clip-path";

  const apply = (raw: number) => {
    const p = Math.min(1, Math.max(0, raw));
    const kx = lerp(card.x, full.x, p);
    const ky = lerp(card.y, full.y, p);
    const kw = lerp(card.w, full.w, p);
    const kh = lerp(card.h, full.h, p);
    const s = kw / W;
    const cy = lerp(cy0, -F, p);
    const h = kh / s;
    page.style.transform = `translate3d(${kx - Ox}px,${ky - Oy - s * cy}px,0) scale(${s})`;
    const r = lerp(radius, 0, p) / s;
    page.style.clipPath = `inset(${cy}px 0px ${boxH - cy - h}px 0px round ${r}px)`;
    if (shade) shade.style.opacity = String(shadeMax * p);
    if (clone && from && to) {
      const x = lerp(from.x, to.x, p);
      const y = lerp(from.y, to.y, p);
      const sx = lerp(from.w, to.w, p) / from.w;
      const sy = lerp(from.h, to.h, p) / from.h;
      clone.style.transform = `translate3d(${x - from.x}px,${y - from.y}px,0) scale(${sx},${sy})`;
      clone.style.borderRadius = `${lerp(fromR, toR, p) / sx}px`;
    }
  };

  let cleared = false;
  const clear = () => {
    if (cleared) return;
    cleared = true;
    page.style.transform = "";
    page.style.transformOrigin = "";
    page.style.clipPath = "";
    page.style.willChange = "";
    if (shade) shade.style.opacity = "0";
    clone?.remove();
    if (cover) cover.style.visibility = "";
    if (hero) hero.style.visibility = "";
  };
  return { apply, clear };
}

/** Critically damped spring from p0 to p1 (response ~0.42 s), rAF driven. */
export function springTo(p0: number, p1: number, v0: number, apply: (p: number) => void, done: () => void) {
  const w = (2 * Math.PI) / 0.42;
  const x0 = p0 - p1;
  const t0 = performance.now();
  let raf = 0;
  const step = (now: number) => {
    const t = (now - t0) / 1000;
    const p = p1 + (x0 + (v0 + w * x0) * t) * Math.exp(-w * t);
    if (t > 1 || (t > 0.08 && Math.abs(p - p1) < 0.0015)) {
      apply(p1);
      raf = 0;
      done();
      return;
    }
    apply(p);
    raf = requestAnimationFrame(step);
  };
  apply(p0);
  raf = requestAnimationFrame(step);
  return () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
}

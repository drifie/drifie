// Pointer-driven specular for the Liquid Glass material (.lg). Moves the
// soft highlight (--lg-gx / --lg-gy) to follow the cursor over any glass
// surface, so light appears to slide across the pane as you point at it.
// Mouse/pen only (hover: hover); touch keeps the resting top-left sheen.
export function initGlassPointer(): () => void {
  if (typeof window === "undefined") return () => {};
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};

  let current: HTMLElement | null = null;
  let frame = 0;
  let px = 0;
  let py = 0;

  const clear = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.removeProperty("--lg-gx");
    el.style.removeProperty("--lg-gy");
  };

  const onMove = (e: PointerEvent) => {
    const t = e.target as Element | null;
    const el = (t && typeof t.closest === "function" ? t.closest(".lg") : null) as HTMLElement | null;
    if (el !== current) {
      clear(current);
      current = el;
    }
    if (!el) return;
    px = e.clientX;
    py = e.clientY;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!current) return;
      const r = current.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const gx = Math.max(0, Math.min(100, ((px - r.left) / r.width) * 100));
      const gy = Math.max(0, Math.min(100, ((py - r.top) / r.height) * 100));
      current.style.setProperty("--lg-gx", gx.toFixed(1) + "%");
      current.style.setProperty("--lg-gy", gy.toFixed(1) + "%");
    });
  };

  const onLeave = () => {
    clear(current);
    current = null;
  };

  document.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  return () => {
    document.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    if (frame) cancelAnimationFrame(frame);
    clear(current);
  };
}

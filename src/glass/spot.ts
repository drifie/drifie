// Moves a soft specular highlight across any .glass-spot surface under the
// pointer (mouse, pen or touch).
export function initGlassSpotlight(): () => void {
  if (typeof window === "undefined") return () => {};
  let last: HTMLElement | null = null;

  const clear = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.removeProperty("--sx");
    el.style.removeProperty("--sy");
  };

  const move = (e: PointerEvent) => {
    const targetEl = e.target as Element | null;
    const target = targetEl?.closest ? (targetEl.closest(".glass-spot") as HTMLElement | null) : null;
    if (last && last !== target) clear(last);
    last = target;
    if (!target) return;
    const r = target.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    target.style.setProperty("--sx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
    target.style.setProperty("--sy", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
  };

  const leave = () => {
    clear(last);
    last = null;
  };

  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointerdown", move, { passive: true });
  document.addEventListener("pointerleave", leave, { passive: true });
  window.addEventListener("blur", leave);
  return () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerdown", move);
    document.removeEventListener("pointerleave", leave);
    window.removeEventListener("blur", leave);
  };
}

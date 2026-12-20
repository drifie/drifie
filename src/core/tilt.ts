import { clamp } from "./storage";

// One global light engine. Pointer movement and phone tilt (web
// DeviceOrientation or the native CoreMotion bridge) are smoothed into CSS
// variables on <html>; the glass surfaces read them for rim highlights and
// specular glare.

const state = {
  tx: 0,
  ty: 0,
  cx: 0,
  cy: 0,
  px: 50,
  py: 22,
  pcx: 50,
  pcy: 22,
  raf: 0,
  pointerOn: 0,
  lastWritten: "",
};

let nativeSeen = false;

function rootEl(): HTMLElement | null {
  return typeof document !== "undefined" ? document.documentElement : null;
}

function write(): void {
  const el = rootEl();
  if (!el) return;
  const rx = Math.round(state.cx * 1000) / 1000;
  const ry = Math.round(state.cy * 1000) / 1000;
  const px = Math.round(state.pcx * 10) / 10;
  const py = Math.round(state.pcy * 10) / 10;
  const sig = rx + "|" + ry + "|" + px + "|" + py + "|" + state.pointerOn;
  if (sig === state.lastWritten) return;
  state.lastWritten = sig;
  el.style.setProperty("--tilt-x", String(rx));
  el.style.setProperty("--tilt-y", String(ry));
  el.style.setProperty("--pointer-x", px + "%");
  el.style.setProperty("--pointer-y", py + "%");
  el.style.setProperty("--pointer-on", String(state.pointerOn));
}

function tick(): void {
  state.raf = 0;
  const k = 0.12;
  state.cx += (state.tx - state.cx) * k;
  state.cy += (state.ty - state.cy) * k;
  state.pcx += (state.px - state.pcx) * 0.14;
  state.pcy += (state.py - state.pcy) * 0.14;
  write();
  const settled =
    Math.abs(state.tx - state.cx) < 0.002 &&
    Math.abs(state.ty - state.cy) < 0.002 &&
    Math.abs(state.px - state.pcx) < 0.05 &&
    Math.abs(state.py - state.pcy) < 0.05;
  if (!settled) state.raf = requestAnimationFrame(tick);
}

function kick(): void {
  if (typeof requestAnimationFrame === "undefined") return;
  if (!state.raf) state.raf = requestAnimationFrame(tick);
}

function setTilt(x: number, y: number): void {
  state.tx = clamp(x, -1, 1);
  state.ty = clamp(y, -1, 1);
  kick();
}

function onPointer(e: PointerEvent): void {
  if (typeof window === "undefined") return;
  const w = window.innerWidth || 1;
  const h = window.innerHeight || 1;
  state.px = clamp((e.clientX / w) * 100, 0, 100);
  state.py = clamp((e.clientY / h) * 100, 0, 100);
  if (!state.pointerOn) {
    state.pointerOn = 1;
    const el = rootEl();
    el?.style.setProperty("--pointer-on", "1");
  }
  kick();
}

function onOrientation(e: DeviceOrientationEvent): void {
  if (nativeSeen) return;
  if (e.gamma == null && e.beta == null) return;
  const x = clamp((e.gamma ?? 0) / 28, -1, 1);
  const y = clamp(((e.beta ?? 45) - 45) / 35, -1, 1);
  setTilt(x, y);
}

export function initGlassLight(): () => void {
  if (typeof window === "undefined") return () => {};

  // Native iOS bridge (CapacitorView.swift) calls this with gravity x/y.
  (window as unknown as Record<string, unknown>).__drifieGlassTilt = (gx: number, gy: number) => {
    nativeSeen = true;
    setTilt(gx, gy + 0.35);
  };

  let orientationAdded = false;
  const addOrientation = () => {
    if (orientationAdded || nativeSeen) return;
    if (typeof window.DeviceOrientationEvent === "undefined") return;
    window.addEventListener("deviceorientation", onOrientation);
    orientationAdded = true;
  };

  const enableOrientation = () => {
    if (nativeSeen) return;
    const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
      .DeviceOrientationEvent;
    if (D && typeof D.requestPermission === "function") {
      D.requestPermission()
        .then((res) => {
          if (res === "granted") addOrientation();
        })
        .catch(() => {});
    } else {
      addOrientation();
    }
  };

  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerdown", onPointer, { passive: true });
  window.addEventListener("pointerdown", enableOrientation, { passive: true, once: true });
  window.addEventListener("touchend", enableOrientation, { passive: true, once: true });

  // Desktop web fallback: no gyro events expected, pointer drives the glass.
  kick();

  return () => {
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("pointerdown", onPointer);
    window.removeEventListener("deviceorientation", onOrientation);
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  };
}

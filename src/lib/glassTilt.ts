// Device-tilt specular for the Liquid Glass material (.lg). Tilting the
// phone moves the white border arcs + prism fringe and slides the inner
// pool of light across every glass pane.
//  - Native iOS app: CoreMotion feeds gravity through window.__drifieTilt
//    (ios/App/App/CapacitorView.swift).
//  - Mobile web / PWA: DeviceOrientationEvent, with iOS's user-gesture
//    permission prompt.
// CSS contract (index.css): --lg-tilt-x / --lg-tilt-y in [-1, 1] move the
// rim gradients, --lg-gx / --lg-gy (percent) move the highlight pool.
declare global {
  interface Window {
    __drifieTilt?: (x: number, y: number) => void;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function initGlassTilt(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const root = document.documentElement;

  // Start where the resting CSS sheen sits (top-left) so the first sensor
  // reading eases in instead of popping.
  let curX = -0.75;
  let curY = -1;
  let targetX = 0;
  let targetY = 0;
  let raf = 0;

  const paint = () => {
    root.style.setProperty("--lg-tilt-x", curX.toFixed(3));
    root.style.setProperty("--lg-tilt-y", curY.toFixed(3));
    root.style.setProperty("--lg-gx", (50 + curX * 40).toFixed(1) + "%");
    root.style.setProperty("--lg-gy", (50 + curY * 40).toFixed(1) + "%");
  };

  const step = () => {
    raf = 0;
    const dx = targetX - curX;
    const dy = targetY - curY;
    if (Math.abs(dx) < 0.0015 && Math.abs(dy) < 0.0015) {
      curX = targetX;
      curY = targetY;
      paint();
      return;
    }
    curX += dx * 0.18;
    curY += dy * 0.18;
    paint();
    raf = requestAnimationFrame(step);
  };

  const setTarget = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    targetX = clamp(x, -1, 1);
    targetY = clamp(y, -1, 1);
    if (!raf) raf = requestAnimationFrame(step);
  };

  // --- Native bridge: CoreMotion gravity in g (x right, y up) ---
  let baseGX: number | null = null;
  let baseGY: number | null = null;
  const feedGravity = (gx: number, gy: number) => {
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;
    if (baseGX === null) baseGX = gx;
    if (baseGY === null) baseGY = gy;
    // 0.38 g (~22 deg) of tilt travels the full rim.
    setTarget((gx - baseGX) / 0.38, (gy - baseGY) / 0.38);
  };
  window.__drifieTilt = feedGravity;

  // --- Web fallback: DeviceOrientationEvent ---
  let baseGamma: number | null = null;
  let baseBeta: number | null = null;
  let orientationAttached = false;
  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    if (baseGamma === null) baseGamma = e.gamma;
    if (baseBeta === null) baseBeta = e.beta;
    // gamma = left/right tilt, beta = front/back tilt. Sign chosen to match
    // the gravity feed (leaning the top back moves the glow downward).
    setTarget((e.gamma - baseGamma) / 24, -(e.beta - baseBeta) / 24);
  };
  const attachOrientation = () => {
    if (orientationAttached) return;
    orientationAttached = true;
    window.addEventListener("deviceorientation", onOrientation, true);
  };

  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  const isNative = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());

  let gestureHandler: (() => void) | null = null;
  let permissionAsked = false;
  const OrientationEvent = (
    window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> | string } }
  ).DeviceOrientationEvent;

  if (!isNative && typeof window.DeviceOrientationEvent !== "undefined") {
    const req = OrientationEvent?.requestPermission;
    if (typeof req === "function") {
      gestureHandler = () => {
        if (permissionAsked) return;
        permissionAsked = true;
        if (gestureHandler) {
          window.removeEventListener("pointerdown", gestureHandler, true);
          window.removeEventListener("touchstart", gestureHandler, true);
        }
        try {
          const res = req.call(window.DeviceOrientationEvent);
          if (res && typeof (res as Promise<string>).then === "function") {
            (res as Promise<string>)
              .then((state) => {
                if (state === "granted") attachOrientation();
              })
              .catch(() => {});
          } else if (res === "granted") {
            attachOrientation();
          }
        } catch {
          /* ignore */
        }
      };
      window.addEventListener("pointerdown", gestureHandler, { capture: true, passive: true });
      window.addEventListener("touchstart", gestureHandler, { capture: true, passive: true });
    } else {
      attachOrientation();
    }
  }

  return () => {
    if (window.__drifieTilt === feedGravity) delete window.__drifieTilt;
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener("deviceorientation", onOrientation, true);
    if (gestureHandler) {
      window.removeEventListener("pointerdown", gestureHandler, true);
      window.removeEventListener("touchstart", gestureHandler, true);
      gestureHandler = null;
    }
    root.style.removeProperty("--lg-tilt-x");
    root.style.removeProperty("--lg-tilt-y");
    root.style.removeProperty("--lg-gx");
    root.style.removeProperty("--lg-gy");
  };
}

// iOS-style navigation stack for the web pages (Library, artist, album,
// playlist, search result pages). The pages are React routes, so this plays
// the role of a UINavigationController / NavigationStack:
//
//  - PUSH: the new page slides in from the right over the current one; the
//    current page slides 30% left and dims (parallax). No fades, so two
//    titles are never visible on top of each other.
//  - POP (back button / history back): the exact reverse.
//  - Left-edge swipe: interactive. The page follows the finger with the
//    previous page sliding in underneath; release past half (or a flick)
//    completes the pop, otherwise it springs back.
//  - Pages below the top stay mounted (hidden), so going back keeps their
//    state and scroll position.
//  - Switching tabs (a different root) resets the stack without animation;
//    the tab bar and mini player never move.
import React from "react";
import { useLocation, useNavigate, useNavigationType, useOutlet } from "react-router-dom";
import { expandController, findExpandTarget, springTo, takeExpand, type ExpandOrigin } from "../lib/expand";

const ROOTS = ["/", "/search", "/jam", "/library", "/profile", "/liked"];
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const DURATION = 380;
const PARALLAX = 0.3;
const DIM = 0.22;
// Card expansion: the page behind dims more so the growing card reads as a card.
const EXPAND_DIM = 0.4;

function isRoot(path: string): boolean {
  return ROOTS.includes(path) || /^\/jam\/[^/]+$/.test(path);
}

interface Entry {
  key: string;
  path: string;
  el: React.ReactNode;
  scroll: number;
  /** Opened by card expansion from the tile with this data-expand-id. */
  expand?: string;
}

type Phase =
  | { kind: "idle" }
  | { kind: "push"; from: string; to: string; origin?: ExpandOrigin }
  | { kind: "pop"; from: string; to: string; startX?: number; instant?: boolean };

export default function NavStack({ scrollRef }: { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const outlet = useOutlet();
  const location = useLocation();
  const navType = useNavigationType();
  const navigate = useNavigate();
  const [stack, setStack] = React.useState<Entry[]>(() => [
    { key: location.key, path: location.pathname, el: outlet, scroll: 0 },
  ]);
  const [phase, setPhase] = React.useState<Phase>({ kind: "idle" });
  const pageRefs = React.useRef(new Map<string, HTMLDivElement>());
  const shadeRefs = React.useRef(new Map<string, HTMLDivElement>());
  const lastKey = React.useRef(location.key);
  const swipe = React.useRef<{ x: number; y: number; t: number; dx: number; active: boolean } | null>(null);
  const edgePop = React.useRef<number | null>(null);
  // Edge swipe on an expanded page already shrank it into its tile.
  const popInstant = React.useRef(false);
  const swipeExpand = React.useRef<{ apply: (p: number) => void; clear: () => void } | null>(null);

  const scroller = () => scrollRef.current;

  // Location changed: push / pop / reset the stack.
  React.useLayoutEffect(() => {
    if (location.key === lastKey.current) return;
    lastKey.current = location.key;
    const path = location.pathname;
    const sc = scroller()?.scrollTop ?? 0;
    const origin = navType === "PUSH" ? takeExpand() : null;
    setStack((prev) => {
      const top = prev[prev.length - 1];
      const below = prev[prev.length - 2];
      const saved = prev.map((e, i) => (i === prev.length - 1 ? { ...e, scroll: sc } : e));
      // Back to the page underneath: pop.
      if (navType === "POP" && below && below.key === location.key) {
        setPhase({ kind: "pop", from: top.key, to: below.key, startX: edgePop.current ?? undefined, instant: popInstant.current });
        edgePop.current = null;
        popInstant.current = false;
        return saved;
      }
      // Tab switch / root / unknown history jump: reset, no animation.
      if (isRoot(path) || navType === "POP" || !top) {
        setPhase({ kind: "idle" });
        requestAnimationFrame(() => {
          const s = scroller();
          if (s) s.scrollTop = 0;
        });
        return [{ key: location.key, path, el: outlet, scroll: 0 }];
      }
      if (navType === "REPLACE") {
        setPhase({ kind: "idle" });
        return [...saved.slice(0, -1), { key: location.key, path, el: outlet, scroll: 0 }];
      }
      // PUSH onto the current stack.
      setPhase({ kind: "push", from: top.key, to: location.key, origin: origin ?? undefined });
      return [...saved, { key: location.key, path, el: outlet, scroll: 0, expand: origin?.id }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // Keep the top page's element fresh (props/state flow as normal).
  const entries = stack.map((e, i) => (i === stack.length - 1 && e.key === location.key ? { ...e, el: outlet } : e));

  // Run push / pop animations imperatively (Web Animations), then settle.
  React.useLayoutEffect(() => {
    if (phase.kind === "idle") {
      window.dispatchEvent(new Event("drifie:nav-end"));
      return;
    }
    window.dispatchEvent(new Event("drifie:nav-start"));
    const fromEl = pageRefs.current.get(phase.from);
    const toEl = pageRefs.current.get(phase.to);
    const fromShade = shadeRefs.current.get(phase.from);
    const toShade = shadeRefs.current.get(phase.to);
    const s = scroller();
    const fromEntry = stack.find((e) => e.key === phase.from);
    const toEntry = stack.find((e) => e.key === phase.to);
    if (!fromEl || !toEl || !s || !fromEntry || !toEntry) {
      finish();
      return;
    }
    // ---- card expansion (Library albums / playlists)
    if (phase.kind === "pop" && phase.instant) {
      // The edge swipe already shrank the page into its tile.
      s.scrollTop = toEntry.scroll;
      fromEl.style.visibility = "hidden";
      toEl.style.display = "";
      toEl.style.transform = "";
      finish();
      return;
    }
    if (phase.kind === "push" && phase.origin) {
      s.scrollTop = 0;
      fromEl.style.transform = `translate3d(0,${-fromEntry.scroll}px,0)`;
      const o = phase.origin;
      const ctl = expandController(toEl, 0, o.card, o.radius, o.cover, fromShade, EXPAND_DIM);
      if (ctl) {
        const stop = springTo(0, 1, 0, ctl.apply, () => {
          ctl.clear();
          fromEl.style.transform = "";
          finish();
        });
        return () => {
          stop();
          ctl.clear();
          fromEl.style.transform = "";
        };
      }
      fromEl.style.transform = "";
    }
    if (phase.kind === "pop" && fromEntry.expand && phase.startX == null) {
      const leavingScroll = s.scrollTop;
      s.scrollTop = toEntry.scroll;
      const dy = s.scrollTop - leavingScroll;
      const t = findExpandTarget(toEl, fromEntry.expand);
      const ctl = t && expandController(fromEl, dy, t.card.getBoundingClientRect(), t.radius, t.cover, toShade, EXPAND_DIM);
      if (ctl) {
        const stop = springTo(1, 0, 0, ctl.apply, () => {
          // Hide before clearing so the page never flashes back full screen.
          fromEl.style.visibility = "hidden";
          ctl.clear();
          finish();
        });
        return () => {
          stop();
          ctl.clear();
        };
      }
      s.scrollTop = leavingScroll;
    }

    const opts = { duration: DURATION, easing: EASE, fill: "forwards" as FillMode };
    const anims: Animation[] = [];
    if (phase.kind === "push") {
      // New page at the top of the scroller; old page frozen at its scroll.
      s.scrollTop = 0;
      const oldY = -fromEntry.scroll;
      anims.push(toEl.animate([{ transform: "translate3d(100%,0,0)" }, { transform: "translate3d(0,0,0)" }], opts));
      anims.push(
        fromEl.animate(
          [{ transform: `translate3d(0,${oldY}px,0)` }, { transform: `translate3d(${-PARALLAX * 100}%,${oldY}px,0)` }],
          opts,
        ),
      );
      if (fromShade) anims.push(fromShade.animate([{ opacity: 0 }, { opacity: DIM }], opts));
    } else {
      // Page underneath comes back at its saved scroll; leaving page slides out.
      const leavingScroll = s.scrollTop;
      s.scrollTop = toEntry.scroll;
      const dy = s.scrollTop - leavingScroll;
      const startX = phase.startX ?? 0;
      const w = fromEl.offsetWidth || window.innerWidth;
      const k = startX / w;
      anims.push(
        fromEl.animate(
          [{ transform: `translate3d(${startX}px,${dy}px,0)` }, { transform: `translate3d(100%,${dy}px,0)` }],
          opts,
        ),
      );
      anims.push(
        toEl.animate(
          [{ transform: `translate3d(${(-PARALLAX + PARALLAX * k) * 100}%,0,0)` }, { transform: "translate3d(0,0,0)" }],
          opts,
        ),
      );
      if (toShade) anims.push(toShade.animate([{ opacity: DIM * (1 - k) }, { opacity: 0 }], opts));
    }
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      // Pop: hide the leaving page BEFORE cancelling its animation. Cancelling
      // drops the transform, and for one frame the page would jump back on
      // top of the screen before React removes it (the "glimpse").
      if (phase.kind === "pop") fromEl.style.visibility = "hidden";
      anims.forEach((a) => a.cancel());
      finish();
    };
    Promise.all(anims.map((a) => a.finished)).then(end, end);
    return () => {
      if (!done) anims.forEach((a) => a.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function finish() {
    if (phase.kind === "pop") {
      setStack((prev) => prev.filter((e) => e.key !== (phase as { from: string }).from));
    }
    setPhase({ kind: "idle" });
  }

  // ---- interactive left-edge swipe back
  const canSwipe = stack.length > 1 && phase.kind === "idle";
  const top = entries[entries.length - 1];
  const under = entries[entries.length - 2];

  const onPointerDown = (e: React.PointerEvent) => {
    if (!canSwipe || e.clientX > 24) return;
    swipe.current = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = swipe.current;
    if (!g || !top || !under) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.active) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) {
        swipe.current = null;
        return;
      }
      g.active = true;
      window.dispatchEvent(new Event("drifie:nav-start"));
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const u = pageRefs.current.get(under.key);
      if (u) u.style.display = "block";
      if (top.expand && u) {
        const s0 = scroller();
        u.style.transform = `translate3d(0,${(s0?.scrollTop ?? 0) - under.scroll}px,0)`;
        const t = findExpandTarget(u, top.expand);
        const topEl0 = pageRefs.current.get(top.key);
        swipeExpand.current =
          (t && topEl0 && expandController(topEl0, 0, t.card.getBoundingClientRect(), t.radius, t.cover, shadeRefs.current.get(under.key), EXPAND_DIM)) || null;
      }
    }
    g.dx = Math.max(0, dx);
    const w = window.innerWidth;
    const k = Math.min(1, g.dx / w);
    if (swipeExpand.current) {
      swipeExpand.current.apply(1 - k);
      return;
    }
    const s = scroller();
    const topEl = pageRefs.current.get(top.key);
    const underEl = pageRefs.current.get(under.key);
    const underShade = shadeRefs.current.get(under.key);
    const dyUnder = (s?.scrollTop ?? 0) - under.scroll;
    if (topEl) topEl.style.transform = `translate3d(${g.dx}px,0,0)`;
    if (underEl) underEl.style.transform = `translate3d(${(-PARALLAX + PARALLAX * k) * 100}%,${dyUnder}px,0)`;
    if (underShade) underShade.style.opacity = String(DIM * (1 - k));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = swipe.current;
    swipe.current = null;
    if (!g || !g.active || !top || !under) return;
    const w = window.innerWidth;
    const v = g.dx / Math.max(1, performance.now() - g.t);
    const topEl = pageRefs.current.get(top.key);
    const underEl = pageRefs.current.get(under.key);
    const underShade = shadeRefs.current.get(under.key);
    const ctl = swipeExpand.current;
    swipeExpand.current = null;
    if (ctl) {
      const k = Math.min(1, g.dx / w);
      const pv = (-v * 1000) / w;
      void (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      if (g.dx > w * 0.35 || (v > 0.5 && g.dx > 30)) {
        // Shrink the rest of the way into the tile, then pop with no animation.
        springTo(1 - k, 0, pv, ctl.apply, () => {
          if (topEl) topEl.style.visibility = "hidden";
          ctl.clear();
          popInstant.current = true;
          navigate(-1);
        });
      } else {
        springTo(1 - k, 1, pv, ctl.apply, () => {
          ctl.clear();
          if (underEl) {
            underEl.style.transform = "";
            underEl.style.display = "none";
          }
          window.dispatchEvent(new Event("drifie:nav-end"));
        });
      }
      return;
    }
    const reset = () => {
      if (topEl) topEl.style.transform = "";
      if (underEl) {
        underEl.style.transform = "";
        // Back to hidden; React shows it again if it becomes the top page.
        underEl.style.display = "none";
      }
      if (underShade) underShade.style.opacity = "0";
    };
    if (g.dx > w * 0.5 || (v > 0.5 && g.dx > 40)) {
      // Complete: the pop animation continues from the finger position.
      edgePop.current = g.dx;
      reset();
      navigate(-1);
    } else {
      // Spring back.
      const s = scroller();
      const dyUnder = (s?.scrollTop ?? 0) - under.scroll;
      const opts = { duration: 260, easing: EASE };
      topEl?.animate([{ transform: `translate3d(${g.dx}px,0,0)` }, { transform: "translate3d(0,0,0)" }], opts);
      const k = g.dx / w;
      const a = underEl?.animate(
        [
          { transform: `translate3d(${(-PARALLAX + PARALLAX * k) * 100}%,${dyUnder}px,0)` },
          { transform: `translate3d(${-PARALLAX * 100}%,${dyUnder}px,0)` },
        ],
        opts,
      );
      void (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      const after = () => {
        reset();
        window.dispatchEvent(new Event("drifie:nav-end"));
      };
      if (a) a.finished.then(after, after);
      else after();
    }
  };

  return (
    <div
      className="nav-stack relative"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {entries.map((e, i) => {
        const isTop = i === entries.length - 1;
        const animating = phase.kind !== "idle" && (phase.from === e.key || phase.to === e.key);
        const inFlow = phase.kind === "pop" ? e.key === phase.to : isTop;
        const visible = isTop || animating;
        return (
          <div
            key={e.key}
            ref={(el) => {
              if (el) pageRefs.current.set(e.key, el);
              else pageRefs.current.delete(e.key);
            }}
            className={`nav-page ${inFlow ? "relative" : "absolute inset-x-0 top-0"}`}
            style={{
              display: visible ? undefined : "none",
              zIndex: phase.kind === "pop" ? (e.key === phase.from ? 2 : 1) : isTop ? 2 : 1,
            }}
            aria-hidden={!isTop}
          >
            <div className="max-w-7xl mx-auto w-full min-w-0 px-5 pt-0 pb-6 sm:pb-8">{e.el}</div>
            <div
              ref={(el) => {
                if (el) shadeRefs.current.set(e.key, el);
                else shadeRefs.current.delete(e.key);
              }}
              className="nav-shade pointer-events-none absolute inset-x-0 bg-black"
              style={{
                opacity: 0,
                top: "calc(-1 * (env(safe-area-inset-top) + 52px))",
                bottom: "calc(-1 * (env(safe-area-inset-bottom) + 156px))",
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

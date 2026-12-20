import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";
import { useDock, flipFrom, slideFrom, ghostOut, DOCK_SPRING } from "../lib/dock";

// Phone navigation: iOS 26 Liquid Glass tab bar - a floating glass
// capsule over the content, the selected tab sitting in a lighter glass
// pill. Bottom margin = home-indicator / gesture-bar inset (min 12px)
// so the capsule never touches the system line.
//
// `min` (scrolling down, like Apple Music): the capsule collapses to a
// single glass circle holding only the current tab's icon, a Search
// circle grows in on the right, and the mini player (NowPlayingBar)
// drops into the gap between them. Scrolling up expands everything.
// Hidden from `md` up, where the sidebar takes over (iPad/desktop layout).
const SPRING = "cubic-bezier(0.32, 0.72, 0, 1)";

export default function MobileTabBar() {
  const min = useDock((s) => s.min);
  const searchOpen = useDock((s) => s.hidden);
  const room = useJamStore((s) => s.room);
  const isPlaying = useJamStore((s) =>
    s.room ? s.room.isPlaying : s.personalPlaying,
  );
  const nav = useNavigate();
  const pathname = useLocation().pathname;
  const jamTarget = room ? `/jam/${room.id}` : "/jam";

  // One shared selection indicator (iOS 26): on a tab change it lifts
  // into a clear glass lens, slides to the new tab with a spring, then
  // settles back into the quiet pill behind it.
  const activeIdx =
    pathname === "/" || pathname === "/library"
      ? 0
      : pathname.startsWith("/search")
        ? 1
        : pathname.startsWith("/jam")
          ? 2
          : pathname.startsWith("/liked")
            ? 3
            : -1;
  // Tab switches are optimistic: the pill/lens moves to the tapped tab
  // immediately and the new page renders two frames later inside a
  // transition, so the heavy page render cannot freeze the animation
  // (that was the "laggy pill switch" on Android).
  const [pendingIdx, setPendingIdx] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (pendingIdx !== null && pendingIdx === activeIdx) setPendingIdx(null);
  }, [activeIdx, pendingIdx]);
  const shownActive = pendingIdx ?? activeIdx;
  const [lifted, setLifted] = React.useState(false);
  const prevIdxRef = React.useRef(shownActive);
  React.useEffect(() => {
    if (prevIdxRef.current === shownActive) return;
    const moved = prevIdxRef.current >= 0 && shownActive >= 0;
    prevIdxRef.current = shownActive;
    if (!moved) return;
    setLifted(true);
    const t = window.setTimeout(() => setLifted(false), 360);
    return () => window.clearTimeout(t);
  }, [shownActive]);

  // Hold-and-drag the lens across the tabs (Apple Music): past an 8 px
  // threshold the lens lifts and follows the finger; the tab under it
  // lights up; releasing switches to that tab. Shorter touches stay
  // normal taps on the NavLinks.
  const tabRoutes = ["/", "/search", jamTarget, "/liked"];
  const goTab = (idx: number) => {
    if (idx === activeIdx) {
      setPendingIdx(null);
      return;
    }
    setPendingIdx(idx);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => React.startTransition(() => nav(tabRoutes[idx]))),
    );
  };
  const onTabClick = (idx: number) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    goTab(idx);
  };
  // iPhone-smooth drag: the lens is moved straight on the DOM once per
  // animation frame with NO CSS transition, and React only re-renders
  // when the highlighted tab changes. (Per-move setState + a restarted
  // 60 ms transition made WebKit step and jitter; Android hid it.)
  const lensRef = React.useRef<HTMLSpanElement | null>(null);
  const dragXRef = React.useRef(0);
  const rafRef = React.useRef(0);
  const [dragging, setDragging] = React.useState(false);
  const [dragIdx, setDragIdx] = React.useState(-1);
  const dragRef = React.useRef<{
    startX: number;
    active: boolean;
    left: number;
    itemW: number;
  } | null>(null);
  const suppressClickRef = React.useRef(false);
  const LIFT = "scale(1.16, 1.22)";
  const applyLens = () => {
    rafRef.current = 0;
    const el = lensRef.current;
    if (el) el.style.transform = `translate3d(${dragXRef.current}px, 0, 0) ${LIFT}`;
  };
  const onCapDown = (e: React.PointerEvent) => {
    if (min || e.button > 0) return;
    const r = capRef.current?.getBoundingClientRect();
    if (!r) return;
    dragRef.current = { startX: e.clientX, active: false, left: r.left, itemW: (r.width - 8) / 4 };
  };
  const onCapMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.active) {
      if (Math.abs(e.clientX - d.startX) < 8) return;
      d.active = true;
      try {
        capRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      setDragging(true);
    }
    const x = Math.max(0, Math.min(3 * d.itemW, e.clientX - d.left - 4 - d.itemW / 2));
    dragXRef.current = x;
    // Apply in the move handler itself: waiting for the next rAF put the
    // update one frame late and could land on alternate frames (felt
    // like 30 fps). WebKit still coalesces to one style flush per frame.
    applyLens();
    const idx = Math.round(x / d.itemW);
    if (idx !== dragIdx) setDragIdx(idx);
  };
  const endDrag = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    setDragging(false);
    setDragIdx(-1);
  };
  const onCapUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d?.active) return;
    const x = Math.max(0, Math.min(3 * d.itemW, e.clientX - d.left - 4 - d.itemW / 2));
    endDrag();
    suppressClickRef.current = true;
    window.setTimeout(() => (suppressClickRef.current = false), 80);
    goTab(Math.round(x / d.itemW));
  };
  const drag = dragging;

  // 60fps collapse/expand: the capsule's layout snaps instantly, its
  // glass layer FLIPs from the old shape (transform only) and the
  // visible tab fades in. No width/margin transitions = no per-frame
  // layout on Android.
  const capRef = React.useRef<HTMLDivElement | null>(null);
  const capBgRef = React.useRef<HTMLSpanElement | null>(null);
  const capRectRef = React.useRef<DOMRect | null>(null);
  // Rects of every tab taken right when min flips (the store notifies
  // synchronously, before React re-renders), so the tab that stays can
  // glide into the circle / back out instead of popping.
  const tabRectsRef = React.useRef<DOMRect[] | null>(null);
  const shownIdxRef = React.useRef(0);
  React.useEffect(
    () =>
      useDock.subscribe((st, prev) => {
        if (st.min === prev.min) return;
        const cap = capRef.current;
        if (!cap) return;
        const tabs = Array.from(cap.querySelectorAll<HTMLElement>("[data-tab]"));
        tabRectsRef.current = tabs.map((t) => t.getBoundingClientRect());
        if (st.min) {
          // The tabs that will be hidden dissolve toward the pill's left
          // end (where the remaining circle ends up) - Apple Music style.
          const capR = cap.getBoundingClientRect();
          const keep = cap.querySelector<HTMLElement>(`[data-tab="${shownIdxRef.current}"]`);
          ghostOut(tabs.filter((t) => t !== keep), capR.left + 28);
        }
      }),
    [],
  );
  React.useLayoutEffect(() => {
    const bg = capBgRef.current;
    if (!bg) return;
    const from = capRectRef.current;
    capRectRef.current = bg.getBoundingClientRect();
    const tabsBefore = tabRectsRef.current;
    tabRectsRef.current = null;
    if (from) {
      const cap = capRef.current;
      if (flipFrom(bg, from, 540) && cap && tabsBefore) {
        const tabs = Array.from(cap.querySelectorAll<HTMLElement>("[data-tab]"));
        slideFrom(tabs, tabsBefore, 540);
      }
    }
  }, [min]);
  React.useEffect(() => {
    const onResize = () => {
      if (capBgRef.current) capRectRef.current = capBgRef.current.getBoundingClientRect();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // In min mode only the active tab keeps its width; the rest collapse.
  // Collapsed circle shows the current tab, or - on pages that are not
  // a tab (artist, album, profile) - the last tab used (Home by default),
  // so the circle is never empty.
  const lastTabRef = React.useRef(0);
  if (activeIdx >= 0) lastTabRef.current = activeIdx;
  const shownIdx = activeIdx >= 0 ? activeIdx : lastTabRef.current;
  shownIdxRef.current = shownIdx;
  const item = (idx: number, active: boolean) =>
    `relative z-[1] flex flex-col items-center justify-center gap-[2px] h-[48px] rounded-full overflow-hidden transition-colors duration-150 ${
      (drag ? idx === dragIdx : pendingIdx !== null ? idx === pendingIdx : active) ? "text-brand" : "text-ink-primary/80"
    } ${
      min
        ? idx === shownIdx
          ? "flex-none w-[48px]"
          : "hidden"
        : "flex-1"
    }`;
  const label = `text-[10px] font-medium tracking-[0.01em] whitespace-nowrap ${min ? "hidden" : ""}`;

  return (
    <nav
      className={`md:hidden shrink-0 relative z-20 px-4 pointer-events-none ${searchOpen ? "!hidden" : ""}`}
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      aria-label="Primary"
    >
      <div className="relative flex items-center pointer-events-none">
        <div
          ref={capRef}
          className="relative isolate flex items-stretch p-1 rounded-full pointer-events-auto select-none"
          style={{ width: min ? 56 : "100%", touchAction: "pan-y" }}
          onPointerDown={onCapDown}
          onPointerMove={onCapMove}
          onPointerUp={onCapUp}
          onPointerCancel={() => {
            dragRef.current = null;
            endDrag();
          }}
          onClickCapture={(e) => {
            if (suppressClickRef.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          <span ref={capBgRef} aria-hidden="true" className="lg lg-prism absolute inset-0 -z-10 rounded-full pointer-events-none" />
          {/* selection pill / travelling lens */}
          <span
            ref={lensRef}
            aria-hidden="true"
            className={`absolute top-1 bottom-1 left-1 rounded-full pointer-events-none will-change-transform ${lifted || drag ? "lg-lens" : "lg-pill"}`}
            style={{
              width: "calc((100% - 8px) / 4)",
              opacity: min || (shownActive < 0 && !drag) ? 0 : 1,
              transform: drag
                ? `translate3d(${dragXRef.current}px, 0, 0) ${LIFT}`
                : `translate3d(${Math.max(0, shownActive) * 100}%, 0, 0) scale(${lifted ? "1.16, 1.22" : "1, 1"})`,
              transition: drag
                ? "background-color 0.2s ease, box-shadow 0.2s ease"
                : `transform 0.46s cubic-bezier(0.34, 1.25, 0.64, 1), opacity 0.25s ease, background-color 0.3s ease, box-shadow 0.3s ease`,
            }}
          />
          <NavLink to="/" end data-tab="0" onClick={onTabClick(0)} className={({ isActive }) => item(0, isActive)}>
            <HomeIcon className="text-[20px] shrink-0" />
            <span className={label}>Home</span>
          </NavLink>
          <NavLink to="/search" data-tab="1" onClick={onTabClick(1)} className={({ isActive }) => item(1, isActive)}>
            <SearchIcon className="text-[20px] shrink-0" />
            <span className={label}>Search</span>
          </NavLink>
          <NavLink to={jamTarget} data-tab="2" onClick={onTabClick(2)} className={({ isActive }) => item(2, isActive)}>
            <span className="relative shrink-0">
              <GroupIcon className="text-[20px]" />
              {room && isPlaying && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-brand ring-2 ring-white/80 dark:ring-black/60" />
              )}
            </span>
            <span className={`${label} max-w-[64px] truncate`}>{room ? room.id : "Jam"}</span>
          </NavLink>
          <NavLink to="/liked" data-tab="3" onClick={onTabClick(3)} className={({ isActive }) => item(3, isActive)}>
            <LibraryIcon className="text-[20px] shrink-0" />
            <span className={label}>Library</span>
          </NavLink>
        </div>

        {/* Search shortcut circle (only while minimised). */}
        <button
          type="button"
          aria-label="Search"
          tabIndex={min ? 0 : -1}
          onClick={() => nav("/search")}
          className="lg lg-btn absolute right-0 w-[56px] h-[56px] rounded-full flex items-center justify-center text-ink-primary"
          style={{
            opacity: min ? 1 : 0,
            // Slides out of the bar's right end (not a centred pop).
            transform: min ? "none" : "translate3d(-30px, 0, 0) scale(0.55)",
            transformOrigin: "right center",
            pointerEvents: min ? "auto" : "none",
            transition: min
              ? `opacity 0.22s ease 0.06s, transform 0.54s ${DOCK_SPRING} 0.04s`
              : `opacity 0.16s ease, transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)`,
          }}
        >
          <SearchIcon className="text-[20px]" />
        </button>
      </div>
    </nav>
  );
}

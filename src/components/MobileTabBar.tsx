import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";
import { useDock, flipFrom, fadeIn } from "../lib/dock";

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
  const [lifted, setLifted] = React.useState(false);
  const prevIdxRef = React.useRef(activeIdx);
  React.useEffect(() => {
    if (prevIdxRef.current === activeIdx) return;
    const moved = prevIdxRef.current >= 0 && activeIdx >= 0;
    prevIdxRef.current = activeIdx;
    if (!moved) return;
    setLifted(true);
    const t = window.setTimeout(() => setLifted(false), 360);
    return () => window.clearTimeout(t);
  }, [activeIdx]);

  // Hold-and-drag the lens across the tabs (Apple Music): past an 8 px
  // threshold the lens lifts and follows the finger; the tab under it
  // lights up; releasing switches to that tab. Shorter touches stay
  // normal taps on the NavLinks.
  const tabRoutes = ["/", "/search", jamTarget, "/liked"];
  const [drag, setDrag] = React.useState<{ x: number; itemW: number } | null>(null);
  const dragRef = React.useRef<{ startX: number; active: boolean; pointerId: number } | null>(null);
  const suppressClickRef = React.useRef(false);
  const lensX = (clientX: number) => {
    const cap = capRef.current;
    if (!cap) return null;
    const r = cap.getBoundingClientRect();
    const itemW = (r.width - 8) / 4;
    const x = Math.max(0, Math.min(3 * itemW, clientX - r.left - 4 - itemW / 2));
    return { x, itemW };
  };
  const onCapDown = (e: React.PointerEvent) => {
    if (min || e.button > 0) return;
    dragRef.current = { startX: e.clientX, active: false, pointerId: e.pointerId };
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
    }
    const pos = lensX(e.clientX);
    if (pos) setDrag(pos);
  };
  const onCapUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d?.active) return;
    const pos = lensX(e.clientX);
    setDrag(null);
    if (!pos) return;
    suppressClickRef.current = true;
    window.setTimeout(() => (suppressClickRef.current = false), 80);
    const idx = Math.round(pos.x / pos.itemW);
    if (idx !== activeIdx) nav(tabRoutes[idx]);
  };
  const dragIdx = drag ? Math.round(drag.x / drag.itemW) : -1;

  // 60fps collapse/expand: the capsule's layout snaps instantly, its
  // glass layer FLIPs from the old shape (transform only) and the
  // visible tab fades in. No width/margin transitions = no per-frame
  // layout on Android.
  const capRef = React.useRef<HTMLDivElement | null>(null);
  const capBgRef = React.useRef<HTMLSpanElement | null>(null);
  const capRectRef = React.useRef<DOMRect | null>(null);
  React.useLayoutEffect(() => {
    const bg = capBgRef.current;
    if (!bg) return;
    const from = capRectRef.current;
    capRectRef.current = bg.getBoundingClientRect();
    if (from) {
      const cap = capRef.current;
      if (flipFrom(bg, from, 460) && cap) fadeIn(Array.from(cap.querySelectorAll("a[aria-current='page']")), 60, 240);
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
  const item = (idx: number, active: boolean) =>
    `relative z-[1] flex flex-col items-center justify-center gap-[2px] h-[54px] rounded-full overflow-hidden transition-[color,transform] duration-200 ${
      (drag ? idx === dragIdx : active) ? "text-brand" : "text-ink-primary/80"
    } ${drag && idx === dragIdx ? "scale-[1.08]" : ""} ${
      min
        ? idx === shownIdx
          ? "flex-none w-[54px]"
          : "hidden"
        : "flex-1"
    }`;
  const label = `text-[10px] font-medium tracking-[0.01em] whitespace-nowrap ${min ? "hidden" : ""}`;

  return (
    <nav
      className="md:hidden shrink-0 relative z-20 px-4 pointer-events-none"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      aria-label="Primary"
    >
      <div className="relative flex items-center pointer-events-none">
        <div
          ref={capRef}
          className="relative isolate flex items-stretch p-1 rounded-full pointer-events-auto select-none"
          style={{ width: min ? 62 : "100%", touchAction: "pan-y" }}
          onPointerDown={onCapDown}
          onPointerMove={onCapMove}
          onPointerUp={onCapUp}
          onPointerCancel={() => {
            dragRef.current = null;
            setDrag(null);
          }}
          onClickCapture={(e) => {
            if (suppressClickRef.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          <span ref={capBgRef} aria-hidden="true" className="lg absolute inset-0 -z-10 rounded-full pointer-events-none" />
          {/* selection pill / travelling lens */}
          <span
            aria-hidden="true"
            className={`absolute top-1 bottom-1 left-1 rounded-full pointer-events-none ${lifted || drag ? "lg-lens" : "lg-pill"}`}
            style={{
              width: "calc((100% - 8px) / 4)",
              opacity: min || (activeIdx < 0 && !drag) ? 0 : 1,
              transform: drag
                ? `translateX(${drag.x}px) scale(1.16, 1.22)`
                : `translateX(${Math.max(0, activeIdx) * 100}%) scale(${lifted ? "1.16, 1.22" : "1, 1"})`,
              transition: drag
                ? "transform 0.06s linear, background-color 0.2s ease, box-shadow 0.2s ease"
                : `transform 0.46s cubic-bezier(0.34, 1.25, 0.64, 1), opacity 0.25s ease, background-color 0.3s ease, box-shadow 0.3s ease`,
            }}
          />
          <NavLink to="/" end className={({ isActive }) => item(0, isActive)}>
            <HomeIcon className="text-[22px] shrink-0" />
            <span className={label}>Home</span>
          </NavLink>
          <NavLink to="/search" className={({ isActive }) => item(1, isActive)}>
            <SearchIcon className="text-[22px] shrink-0" />
            <span className={label}>Search</span>
          </NavLink>
          <NavLink to={jamTarget} className={({ isActive }) => item(2, isActive)}>
            <span className="relative shrink-0">
              <GroupIcon className="text-[22px]" />
              {room && isPlaying && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-brand ring-2 ring-white/80 dark:ring-black/60" />
              )}
            </span>
            <span className={`${label} max-w-[64px] truncate`}>{room ? room.id : "Jam"}</span>
          </NavLink>
          <NavLink to="/liked" className={({ isActive }) => item(3, isActive)}>
            <LibraryIcon className="text-[22px] shrink-0" />
            <span className={label}>Library</span>
          </NavLink>
        </div>

        {/* Search shortcut circle (only while minimised). */}
        <button
          type="button"
          aria-label="Search"
          tabIndex={min ? 0 : -1}
          onClick={() => nav("/search")}
          className="lg lg-btn absolute right-0 w-[62px] h-[62px] rounded-full flex items-center justify-center text-ink-primary"
          style={{
            opacity: min ? 1 : 0,
            transform: min ? "scale(1)" : "scale(0.5)",
            pointerEvents: min ? "auto" : "none",
            transition: `opacity 0.35s ease, transform 0.5s ${SPRING}`,
          }}
        >
          <SearchIcon className="text-[22px]" />
        </button>
      </div>
    </nav>
  );
}

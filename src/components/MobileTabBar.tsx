import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";
import { useDock } from "../lib/dock";
import { pressProps } from "../lib/motion";

// Phone navigation: Apple Music style Liquid Glass dock.
//
// Expanded: a floating glass capsule with 4 tabs (icon over label) and a
// lighter glass highlight capsule that springs between tabs.
// Collapsed (scrolling down, mini-player present): the tab pill gives way
// to a Home circle (left), the mini-player merged in the middle (rendered
// by NowPlayingBar) and a Search circle (right).
// Without a track the pill simply shrinks to icons only.
// Hidden from `md` up, where the sidebar takes over (iPad/desktop layout).
export default function MobileTabBar() {
  const searchOpen = useDock((s) => s.hidden);
  const min = useDock((s) => s.min);
  const hasTrack = useDock((s) => s.hasTrack);
  const room = useJamStore((s) => s.room);
  const isPlaying = useJamStore((s) =>
    s.room ? s.room.isPlaying : s.personalPlaying,
  );
  const nav = useNavigate();
  const pathname = useLocation().pathname;
  const jamTarget = room ? `/jam/${room.id}` : "/jam";

  const activeIdx =
    pathname === "/"
      ? 0
      : pathname.startsWith("/search")
        ? 1
        : pathname.startsWith("/jam")
          ? 2
          : pathname.startsWith("/liked") || pathname.startsWith("/library")
            ? 3
            : -1;

  // Tab switches are optimistic: the selected capsule moves to the tapped
  // tab immediately and the new page renders two frames later inside a
  // transition, so the heavy page render cannot freeze the switch.
  const [pendingIdx, setPendingIdx] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (pendingIdx !== null && pendingIdx === activeIdx) setPendingIdx(null);
  }, [activeIdx, pendingIdx]);
  const shownActive = pendingIdx ?? activeIdx;

  // New tab's icon does a small spring bounce (1.0 -> 1.15 -> 1.0).
  const [bounceIdx, setBounceIdx] = React.useState(-1);
  const prevActiveRef = React.useRef(shownActive);
  React.useEffect(() => {
    if (prevActiveRef.current === shownActive) return;
    prevActiveRef.current = shownActive;
    if (shownActive < 0) return;
    setBounceIdx(shownActive);
    const t = window.setTimeout(() => setBounceIdx(-1), 560);
    return () => window.clearTimeout(t);
  }, [shownActive]);

  const tabRoutes = ["/", "/search", jamTarget, "/library"];
  const goTab = (idx: number) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    if (idx === activeIdx) {
      setPendingIdx(null);
      if (useDock.getState().min) useDock.getState().setMin(false);
      return;
    }
    setPendingIdx(idx);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => React.startTransition(() => nav(tabRoutes[idx]))),
    );
  };

  const showCircles = min && hasTrack;
  const circleGo = (idx: number) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    if (idx === activeIdx) {
      e.preventDefault();
      setPendingIdx(null);
      useDock.getState().setMin(false);
    }
  };

  const tabClass = (idx: number) => `tab-item sp ${shownActive === idx ? "tab-item-on" : ""}`;
  const iconClass = (idx: number) => `tab-ico ${bounceIdx === idx ? "tab-bounce" : ""}`;

  return (
    <nav
      className={`dock-nav md:hidden relative z-20 pointer-events-none ${searchOpen ? "!hidden" : ""}`}
      aria-label="Primary"
    >
      <div
        className={`tabbar pointer-events-auto select-none ${
          showCircles ? "tabbar-hidden" : min ? "tabbar-compact" : ""
        }`}
        role="tablist"
      >
        <span className="tab-bg dock-glass" aria-hidden="true" />
        <span
          className="tab-highlight"
          aria-hidden="true"
          style={{
            transform: `translate3d(${Math.max(0, shownActive) * 100}%, 0, 0)`,
            opacity: shownActive >= 0 ? 1 : 0,
          }}
        />
        <NavLink to="/" end role="tab" aria-selected={shownActive === 0} onClick={goTab(0)} className={tabClass(0)} {...pressProps()}>
          <span className={iconClass(0)}>
            <HomeIcon className="text-[24px] shrink-0" />
          </span>
          <span className="tab-label">Home</span>
        </NavLink>
        <NavLink to="/search" role="tab" aria-selected={shownActive === 1} onClick={goTab(1)} className={tabClass(1)} {...pressProps()}>
          <span className={iconClass(1)}>
            <SearchIcon className="text-[24px] shrink-0" />
          </span>
          <span className="tab-label">Search</span>
        </NavLink>
        <NavLink to={jamTarget} role="tab" aria-selected={shownActive === 2} onClick={goTab(2)} className={tabClass(2)} {...pressProps()}>
          <span className={`${iconClass(2)} relative shrink-0`}>
            <GroupIcon className="text-[24px]" />
            {room && isPlaying && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white/90 dark:ring-black/40" />
            )}
          </span>
          <span className="tab-label max-w-[64px] truncate">{room ? room.id : "Jam"}</span>
        </NavLink>
        <NavLink to="/library" role="tab" aria-selected={shownActive === 3} onClick={goTab(3)} className={tabClass(3)} {...pressProps()}>
          <span className={iconClass(3)}>
            <LibraryIcon className="text-[24px] shrink-0" />
          </span>
          <span className="tab-label">Library</span>
        </NavLink>
      </div>

      {/* Collapsed row: Home circle (left) + Search circle (right). The
          mini-player slides into the gap between them from NowPlayingBar. */}
      <div className={`dock-circles ${showCircles ? "dock-circles-on" : ""}`} aria-hidden={!showCircles}>
        <NavLink
          to="/"
          end
          className="dock-circle dock-circle-home sp"
          aria-label="Home"
          tabIndex={showCircles ? 0 : -1}
          onClick={circleGo(0)}
          {...pressProps()}
        >
          <span className="circle-bg dock-glass" aria-hidden="true" />
          <span className="circle-ico">
            <HomeIcon className="text-[24px]" />
          </span>
        </NavLink>
        <NavLink
          to="/search"
          className="dock-circle dock-circle-search sp"
          aria-label="Search"
          tabIndex={showCircles ? 0 : -1}
          onClick={circleGo(1)}
          {...pressProps()}
        >
          <span className="circle-bg dock-glass" aria-hidden="true" />
          <span className="circle-ico">
            <SearchIcon className="text-[24px]" />
          </span>
        </NavLink>
      </div>
    </nav>
  );
}

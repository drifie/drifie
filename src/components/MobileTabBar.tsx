import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";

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

export default function MobileTabBar({ min = false }: { min?: boolean }) {
  const room = useJamStore((s) => s.room);
  const isPlaying = useJamStore((s) =>
    s.room ? s.room.isPlaying : s.personalPlaying,
  );
  const nav = useNavigate();
  const jamTarget = room ? `/jam/${room.id}` : "/jam";

  // In min mode only the active tab keeps its width; the rest collapse.
  const item = (active: boolean) =>
    `flex flex-col items-center justify-center gap-[2px] h-[54px] rounded-full overflow-hidden transition-all duration-500 active:scale-[1.06] ${
      active ? "text-brand" : "text-ink-primary/80"
    } ${
      min
        ? active
          ? "flex-none w-[54px]"
          : "flex-none w-0 opacity-0 pointer-events-none"
        : `flex-1 ${active ? "bg-black/[0.07] dark:bg-white/[0.12]" : ""}`
    }`;
  const label = `text-[10px] font-medium tracking-[0.01em] whitespace-nowrap transition-all duration-300 ${
    min ? "h-0 opacity-0" : "h-3"
  }`;

  return (
    <nav
      className="md:hidden shrink-0 relative z-20 px-4"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      aria-label="Primary"
    >
      <div className="relative flex items-center">
        <div
          className="lg flex items-stretch p-1 rounded-full"
          style={{
            width: min ? 62 : "100%",
            transition: `width 0.5s ${SPRING}`,
          }}
        >
          <NavLink to="/" end className={({ isActive }) => item(isActive)}>
            <HomeIcon className="text-[22px] shrink-0" />
            <span className={label}>Home</span>
          </NavLink>
          <NavLink to="/search" className={({ isActive }) => item(isActive)}>
            <SearchIcon className="text-[22px] shrink-0" />
            <span className={label}>Search</span>
          </NavLink>
          <NavLink to={jamTarget} className={({ isActive }) => item(isActive)}>
            <span className="relative shrink-0">
              <GroupIcon className="text-[22px]" />
              {room && isPlaying && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-brand ring-2 ring-white/80 dark:ring-black/60" />
              )}
            </span>
            <span className={`${label} max-w-[64px] truncate`}>{room ? room.id : "Jam"}</span>
          </NavLink>
          <NavLink to="/liked" className={({ isActive }) => item(isActive)}>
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

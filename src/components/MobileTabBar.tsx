import React from "react";
import { NavLink } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";

// Phone navigation: a floating Liquid Glass tab bar (iOS 26/27 style).
// Hidden from `md` up, where the sidebar takes over (iPad/desktop layout).
export default function MobileTabBar() {
  const room = useJamStore((s) => s.room);
  const isPlaying = useJamStore((s) =>
    s.room ? s.room.isPlaying : s.personalPlaying,
  );
  const jamTarget = room ? `/jam/${room.id}` : "/jam";

  const item = (active: boolean) =>
    `flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] px-2 rounded-full transition active:scale-95 [&>svg]:transition-transform [&>svg]:duration-300 ${
      active
        ? "text-brand bg-white/60 dark:bg-white/15 shadow-card ring-1 ring-white/50 dark:ring-white/20 [&>svg]:scale-110"
        : "text-ink-secondary"
    }`;

  return (
    <nav
      className="md:hidden px-3 shrink-0 relative z-20"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      aria-label="Primary"
    >
      <div className="rounded-[28px] bg-white/85 dark:bg-neutral-900/90 backdrop-blur-md shadow-popover ring-1 ring-black/5 dark:ring-white/10 flex items-center justify-around px-2 py-1.5">
        <NavLink to="/" end className={({ isActive }) => item(isActive)}>
          <HomeIcon className="text-[22px]" />
          <span className="text-[10px] font-semibold">Home</span>
        </NavLink>
        <NavLink to="/search" className={({ isActive }) => item(isActive)}>
          <SearchIcon className="text-[22px]" />
          <span className="text-[10px] font-semibold">Search</span>
        </NavLink>
        <NavLink to={jamTarget} className={({ isActive }) => item(isActive)}>
          <span className="relative">
            <GroupIcon className="text-[22px]" />
            {room && isPlaying && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-brand animate-pulse" />
            )}
          </span>
          <span className="text-[10px] font-semibold">{room ? room.id : "Jam"}</span>
        </NavLink>
        <NavLink to="/liked" className={({ isActive }) => item(isActive)}>
          <LibraryIcon className="text-[22px]" />
          <span className="text-[10px] font-semibold">Library</span>
        </NavLink>
      </div>
    </nav>
  );
}

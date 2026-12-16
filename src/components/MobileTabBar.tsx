import React from "react";
import { NavLink } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";

// Phone navigation: iOS 26 Liquid Glass tab bar - a floating glass
// capsule over the content, the selected tab sitting in a lighter glass
// pill. Bottom margin = home-indicator / gesture-bar inset (min 12px)
// so the capsule never touches the system line.
// Hidden from `md` up, where the sidebar takes over (iPad/desktop layout).
export default function MobileTabBar() {
  const room = useJamStore((s) => s.room);
  const isPlaying = useJamStore((s) =>
    s.room ? s.room.isPlaying : s.personalPlaying,
  );
  const jamTarget = room ? `/jam/${room.id}` : "/jam";

  const item = (active: boolean) =>
    `flex-1 flex flex-col items-center justify-center gap-[2px] h-[54px] rounded-full transition-[background-color,transform] duration-300 active:scale-[1.06] ${
      active ? "text-brand bg-black/[0.07] dark:bg-white/[0.12]" : "text-ink-primary/80"
    }`;

  return (
    <nav
      className="md:hidden shrink-0 relative z-20 px-4"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      aria-label="Primary"
    >
      <div className="lg flex items-stretch p-1 rounded-full">
        <NavLink to="/" end className={({ isActive }) => item(isActive)}>
          <HomeIcon className="text-[22px]" />
          <span className="text-[10px] font-medium tracking-[0.01em]">Home</span>
        </NavLink>
        <NavLink to="/search" className={({ isActive }) => item(isActive)}>
          <SearchIcon className="text-[22px]" />
          <span className="text-[10px] font-medium tracking-[0.01em]">Search</span>
        </NavLink>
        <NavLink to={jamTarget} className={({ isActive }) => item(isActive)}>
          <span className="relative">
            <GroupIcon className="text-[22px]" />
            {room && isPlaying && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-brand ring-2 ring-white/80 dark:ring-black/60" />
            )}
          </span>
          <span className="text-[10px] font-medium tracking-[0.01em] max-w-[64px] truncate">{room ? room.id : "Jam"}</span>
        </NavLink>
        <NavLink to="/liked" className={({ isActive }) => item(isActive)}>
          <LibraryIcon className="text-[22px]" />
          <span className="text-[10px] font-medium tracking-[0.01em]">Library</span>
        </NavLink>
      </div>
    </nav>
  );
}

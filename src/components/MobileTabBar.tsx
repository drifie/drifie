import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { HomeIcon, SearchIcon, GroupIcon, LibraryIcon } from "./icons";
import { useDock } from "../lib/dock";

// Phone navigation: PCRemote's floating Liquid Glass tab pill.
// 62px tall, radius 31, 4 items (70x52, radius 26), selected item on a
// soft capsule (rgba(17,18,20,0.06)) with cobalt glyph + label.
// Hidden from `md` up, where the sidebar takes over (iPad/desktop layout).
export default function MobileTabBar() {
  const searchOpen = useDock((s) => s.hidden);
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

  const tabRoutes = ["/", "/search", jamTarget, "/liked"];
  const goTab = (idx: number) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    if (idx === activeIdx) {
      setPendingIdx(null);
      return;
    }
    setPendingIdx(idx);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => React.startTransition(() => nav(tabRoutes[idx]))),
    );
  };
  const item = (idx: number) => `tab-item ${shownActive === idx ? "tab-item-on" : ""}`;

  return (
    <nav
      className={`md:hidden shrink-0 relative z-20 px-4 pointer-events-none ${searchOpen ? "!hidden" : ""}`}
      style={{ paddingBottom: "max(calc(env(safe-area-inset-bottom) - 2px), 14px)" }}
      aria-label="Primary"
    >
      <div className="flex items-center justify-center pointer-events-none">
        <div className="tabbar lg pointer-events-auto select-none" role="tablist">
          <NavLink to="/" end role="tab" aria-selected={shownActive === 0} onClick={goTab(0)} className={item(0)}>
            <HomeIcon className="text-[24px] shrink-0" />
            <span className="tab-label">Home</span>
          </NavLink>
          <NavLink to="/search" role="tab" aria-selected={shownActive === 1} onClick={goTab(1)} className={item(1)}>
            <SearchIcon className="text-[24px] shrink-0" />
            <span className="tab-label">Search</span>
          </NavLink>
          <NavLink to={jamTarget} role="tab" aria-selected={shownActive === 2} onClick={goTab(2)} className={item(2)}>
            <span className="relative shrink-0">
              <GroupIcon className="text-[24px]" />
              {room && isPlaying && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white/90 dark:ring-black/40" />
              )}
            </span>
            <span className="tab-label max-w-[64px] truncate">{room ? room.id : "Jam"}</span>
          </NavLink>
          <NavLink to="/liked" role="tab" aria-selected={shownActive === 3} onClick={goTab(3)} className={item(3)}>
            <LibraryIcon className="text-[24px] shrink-0" />
            <span className="tab-label">Library</span>
          </NavLink>
        </div>
      </div>
    </nav>
  );
}

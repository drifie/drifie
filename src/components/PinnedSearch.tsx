// Search field that scrolls with the page, then pins at the top and turns
// into liquid glass (Apple Music Search tab). Used on Home and Search.
//
// The glass amount (--k, 0 = normal solid field, 1 = full glass) follows the
// scroll position continuously: it ramps over the 40 pt after the field
// reaches its pinned spot, so content sliding under it fades into view through
// the blur instead of a sudden switch. Written straight to the element on
// scroll (one write per frame), no React render. Tapping opens the shared
// search screen.
import React from "react";
import { SearchIcon } from "./icons";

const MicIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

export default function PinnedSearch({ placeholder, onOpen }: { placeholder: string; onOpen: () => void }) {
  const sentinel = React.useRef<HTMLDivElement | null>(null);
  const bar = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    const b = bar.current;
    const scroller = b?.closest(".overflow-y-auto") as HTMLElement | null;
    if (!b || !scroller) return;
    let raf = 0;
    let last = -1;
    const read = () => {
      raf = 0;
      const s = sentinel.current;
      if (!s || !bar.current) return;
      // Where the field pins (screen y): scroller top + its padding + sticky top.
      const pinnedY =
        scroller.getBoundingClientRect().top +
        (parseFloat(getComputedStyle(scroller).paddingTop) || 0) +
        (parseFloat(getComputedStyle(bar.current).top) || 0);
      // Where it would be if it were not sticky (its place under the title).
      const naturalY = s.getBoundingClientRect().top;
      const k = Math.min(1, Math.max(0, (pinnedY - naturalY) / 40));
      const r = Math.round(k * 100) / 100;
      if (r === last) return;
      last = r;
      bar.current.style.setProperty("--k", String(r));
      bar.current.dataset.pinned = r > 0 ? "1" : "";
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <div ref={sentinel} aria-hidden="true" className="h-0" />
      <button
        ref={bar}
        type="button"
        onClick={onOpen}
        className="pinned-search search-pill mb-5 w-full text-left"
        aria-label="Search songs, artists, albums and playlists"
      >
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <span className="text-ink-tertiary text-[17px] truncate flex-1">{placeholder}</span>
        <MicIcon className="text-ink-tertiary text-[17px] shrink-0" />
      </button>
    </>
  );
}

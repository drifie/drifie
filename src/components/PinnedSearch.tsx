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
import { useDock } from "../lib/dock";
import { postDock } from "../lib/nativeDock";
import { useSearchSession } from "./SearchScreen";

const MicIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

export default function PinnedSearch({ placeholder, onOpen }: { placeholder: string; onOpen: () => void }) {
  const sentinel = React.useRef<HTMLDivElement | null>(null);
  const bar = React.useRef<HTMLButtonElement | null>(null);
  const native = useDock((s) => s.native);
  const nativeSearch = useDock((s) => s.nativeSearch);
  const modal = useDock((s) => s.modal > 0);
  const searchOpen = useSearchSession((s) => s.open);
  const navBusy = React.useRef(false);
  const lastPost = React.useRef("");

  React.useEffect(() => {
    const b = bar.current;
    const scroller = b?.closest(".overflow-y-auto") as HTMLElement | null;
    if (!b || !scroller) return;
    let raf = 0;
    let lastK = -1;
    const post = (msg: Record<string, unknown>) => {
      if (!native) return;
      const key = JSON.stringify(msg);
      if (key === lastPost.current) return;
      lastPost.current = key;
      postDock({ kind: "searchbar", ...msg });
    };
    const read = () => {
      raf = 0;
      const s = sentinel.current;
      const el = bar.current;
      if (!s || !el) return;
      // Where the field pins (screen y): scroller top + its padding + sticky top.
      const pinnedY =
        scroller.getBoundingClientRect().top +
        (parseFloat(getComputedStyle(scroller).paddingTop) || 0) +
        (parseFloat(getComputedStyle(el).top) || 0);
      // Where it would be if it were not sticky (its place under the title).
      const naturalY = s.getBoundingClientRect().top;
      const k = Math.min(1, Math.max(0, (pinnedY - naturalY) / 40));
      const r = Math.round(k * 100) / 100;
      if (r !== lastK) {
        lastK = r;
        el.style.setProperty("--k", String(r));
        el.dataset.pinned = r > 0 ? "1" : "";
      }
      // iOS: the native Liquid Glass pill takes over exactly where it pins.
      const page = el.closest(".nav-page");
      const pageVisible = el.offsetParent !== null && page?.getAttribute("aria-hidden") !== "true";
      const show = r > 0 && pageVisible && !navBusy.current && !modal && !searchOpen;
      if (show) {
        const rect = el.getBoundingClientRect();
        post({
          visible: true,
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
          k: r,
          placeholder,
        });
      } else {
        post({ visible: false });
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    const onNavStart = () => {
      navBusy.current = true;
      read();
    };
    const onNavEnd = () => {
      navBusy.current = false;
      onScroll();
    };
    read();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("drifie:nav-start", onNavStart);
    window.addEventListener("drifie:nav-end", onNavEnd);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("drifie:nav-start", onNavStart);
      window.removeEventListener("drifie:nav-end", onNavEnd);
      if (raf) cancelAnimationFrame(raf);
      if (native) {
        lastPost.current = "";
        postDock({ kind: "searchbar", visible: false });
      }
    };
  }, [native, modal, searchOpen, placeholder]);

  return (
    <>
      <div ref={sentinel} aria-hidden="true" className="h-0" />
      <button
        ref={bar}
        type="button"
        onClick={onOpen}
        data-native={native && nativeSearch ? "1" : ""}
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

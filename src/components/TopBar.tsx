import React from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { ChevronLeftIcon, ChevronRightIcon, GroupIcon } from "./icons";
import { loadAvatar } from "../lib/avatar";

// Half-filled contrast circle: one clean glyph for light/dark.
const ContrastIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" {...p}>
    <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
  </svg>
);

export default function TopBar({ title }: { title: string }) {
  const nav = useNavigate();
  const room = useJamStore((s) => s.room);
  const myId = useJamStore((s) => s.myId);
  const myName = useJamStore((s) => s.myName);
  const [theme, setTheme] = React.useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("drifie:theme");
      if (saved === "dark" || saved === "light") return saved;
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [avatar, setAvatar] = React.useState<string | null>(() => loadAvatar());
  React.useEffect(() => {
    const sync = () => setAvatar(loadAvatar());
    window.addEventListener("drifie:avatar", sync);
    return () => window.removeEventListener("drifie:avatar", sync);
  }, []);
  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("drifie:theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  // Theme switch with a circular reveal: the new theme grows out of the
  // toggle button and covers the screen (View Transitions API, iOS 18+
  // WebKit / Android WebView 111+). Older engines just switch instantly.
  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = theme === "dark" ? "light" : "dark";
    const apply = () => {
      document.documentElement.classList.toggle("dark", next === "dark");
      // index.html paints an inline startup colour; drop it so the
      // stylesheet colour of the new theme shows on overscroll.
      document.documentElement.style.backgroundColor = "";
      flushSync(() => setTheme(next));
    };
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduce) {
      apply();
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const vt = doc.startViewTransition(apply);
    vt.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 520, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {});
  };

  return (
    // Floats over the scrolling page (iOS 26): a scroll-edge fade behind,
    // Liquid Glass capsules for the controls. Safe-area padding sits on
    // the <header>; the row has its own fixed height so buttons stay
    // vertically centred (they used to sit on the bottom hairline).
    <header className="absolute top-0 inset-x-0 z-10 pt-[env(safe-area-inset-top)] pointer-events-none">
     <div aria-hidden="true" className="lg-edge-top absolute inset-x-0 top-0 -bottom-5" />
     <div className="relative h-[52px] sm:h-14 px-4 sm:px-6 flex items-center justify-between gap-2 [&_button]:pointer-events-auto">
      <div className="flex flex-1 items-center gap-1 sm:gap-2 min-w-0">
        <button
          className="lg lg-btn w-9 h-9 rounded-full text-ink-primary hidden sm:inline-flex items-center justify-center"
          onClick={() => nav(-1)}
          aria-label="Go back"
        >
          <ChevronLeftIcon className="text-base" />
        </button>
        <button
          className="lg lg-btn w-9 h-9 rounded-full text-ink-primary hidden sm:inline-flex items-center justify-center"
          onClick={() => nav(1)}
          aria-label="Go forward"
        >
          <ChevronRightIcon className="text-base" />
        </button>
        <h1 className="ml-0 sm:ml-3 text-[22px] sm:text-2xl font-bold tracking-[-0.02em] text-ink-primary truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {room ? (
          <button
            onClick={() => nav(`/jam/${room.id}`)}
            className="lg lg-btn flex items-center gap-1.5 h-9 px-3.5 rounded-full text-brand"
            title="Open jam room"
          >
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-brand" />
            <span className="text-[13px] font-semibold truncate max-w-[84px] sm:max-w-none">
              {room.id}
            </span>
          </button>
        ) : (
          <button
            className="lg lg-btn h-9 px-3.5 rounded-full text-brand text-[13px] sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
            onClick={() => nav("/jam")}
          >
            <GroupIcon className="text-[15px]" />
            <span className="hidden sm:inline">Start a Jam</span>
            <span className="sm:hidden">Jam</span>
          </button>
        )}
        <button
          className="lg lg-btn w-9 h-9 rounded-full flex items-center justify-center text-brand shrink-0"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          <ContrastIcon className="text-[20px]" />
        </button>
        <button
          className="lg-btn w-9 h-9 rounded-full bg-[#8e8e93] dark:bg-[#636366] text-white flex items-center justify-center font-semibold text-[13px] shrink-0 cursor-pointer overflow-hidden ring-[1.5px] ring-white/70 dark:ring-white/25"
          title={myName || "guest"}
          aria-label="Open your profile"
          onClick={() => nav("/profile")}
        >
          {avatar ? (
            <img src={avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            (room && myId ? (room.members.find((m) => m.id === myId)?.name ?? myName) : myName ?? "G")
              .slice(0, 1)
              .toUpperCase()
          )}
        </button>
      </div>
     </div>
    </header>
  );
}
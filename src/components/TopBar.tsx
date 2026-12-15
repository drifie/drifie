import React from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { ChevronLeftIcon, ChevronRightIcon, GroupIcon } from "./icons";
import { loadAvatar } from "../lib/avatar";

const MoonIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
  </svg>
);

const SunIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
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

  return (
    <header className="min-h-[56px] sm:h-16 pt-[env(safe-area-inset-top)] px-2.5 sm:px-6 flex items-center justify-between shrink-0 sticky top-0 z-10 gap-1.5 bg-white/45 dark:bg-black/40 backdrop-blur-2xl backdrop-saturate-150 border-b border-white/50 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
      <div className="flex flex-1 items-center gap-1 sm:gap-2 min-w-0">
        <button
          className="btn-circle-md w-8 h-8 hidden sm:inline-flex"
          onClick={() => nav(-1)}
          aria-label="Go back"
        >
          <ChevronLeftIcon className="text-base" />
        </button>
        <button
          className="btn-circle-md w-8 h-8 hidden sm:inline-flex"
          onClick={() => nav(1)}
          aria-label="Go forward"
        >
          <ChevronRightIcon className="text-base" />
        </button>
        <h1 className="ml-1 sm:ml-3 text-lg sm:text-[22px] font-bold tracking-tight text-ink-primary truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {room ? (
          <button
            onClick={() => nav(`/jam/${room.id}`)}
            className="glass-chip flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full transition"
            title="Open jam room"
          >
            <span className="inline-block w-2 h-2 rounded-full bg-brand animate-pulse" />
            <span className="text-[10px] sm:text-xs font-semibold tracking-wider uppercase text-ink-primary truncate max-w-[80px] sm:max-w-none">
              {room.id}
            </span>
          </button>
        ) : (
          <button
            className="btn-pill-brand px-2.5 sm:px-5 h-8 sm:h-9 text-[11px] sm:text-sm inline-flex items-center gap-1 sm:gap-1.5 shrink-0"
            onClick={() => nav("/jam")}
          >
            <GroupIcon className="text-sm" />
            <span className="hidden sm:inline">Start a Jam</span>
            <span className="sm:hidden">Jam</span>
          </button>
        )}
        <button
          className="glass-chip w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-ink-primary shrink-0 transition active:scale-95"
          onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          {theme === "dark" ? <SunIcon className="text-[17px]" /> : <MoonIcon className="text-[17px]" />}
        </button>
        <button
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-brand text-white ring-2 ring-white/60 shadow-card flex items-center justify-center font-bold text-xs sm:text-sm shrink-0 cursor-pointer active:scale-90 transition overflow-hidden"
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
    </header>
  );
}
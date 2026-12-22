import React from "react";
import { applyColorTheme, colorThemeMode, DEFAULT_THEME } from "../lib/themes";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { GroupIcon } from "./icons";
import { loadAvatar } from "../lib/avatar";

// Half-filled contrast circle: one clean glyph for light/dark.
const ContrastIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" {...p}>
    <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
  </svg>
);

type TetherTone = "green" | "amber" | "grey";
const DOT_COLOR: Record<TetherTone, string> = {
  green: "rgb(var(--green))",
  amber: "rgb(var(--amber))",
  grey: "#9CA1AB",
};

// PCRemote top bar: Live Tether pill on the left (aligned to the 20pt
// content margin), circular glass buttons on the right (NAV_INSET 16),
// a scroll-edge hairline that fades in as content passes underneath and
// a compact centred nav title (17/600) on wide screens.
export default function TopBar({
  title,
  scrollRef,
}: {
  title: string;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const nav = useNavigate();
  const room = useJamStore((s) => s.room);
  const myId = useJamStore((s) => s.myId);
  const myName = useJamStore((s) => s.myName);
  const hostDisconnected = useJamStore((s) => s.hostDisconnected);
  const [theme, setTheme] = React.useState<"light" | "dark">(() => {
    try {
      const forced = colorThemeMode();
      if (forced) return forced;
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
    if (colorThemeMode()) return; // a colour theme owns the mode
    try {
      localStorage.setItem("drifie:theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  // Theme picked in Profile: follow its light/dark mode.
  React.useEffect(() => {
    const sync = () => {
      const forced = colorThemeMode();
      if (forced) setTheme(forced);
      else setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    };
    window.addEventListener("drifie:colorTheme", sync);
    return () => window.removeEventListener("drifie:colorTheme", sync);
  }, []);

  // Scroll-linked chrome: hairline + compact title fade in over y 24..46
  // (listener on the shell scroller so the page tree never re-renders).
  const [scrollOpacity, setScrollOpacity] = React.useState(0);
  React.useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const y = el.scrollTop;
      const o = Math.min(1, Math.max(0, (y - 24) / 22));
      const rounded = Math.round(o * 100) / 100;
      setScrollOpacity((prev) => (prev === rounded ? prev : rounded));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [scrollRef]);

  // Theme switch with a circular reveal: the new theme grows out of the
  // toggle button and covers the screen (View Transitions API, iOS 18+
  // WebKit / Android WebView 111+). Older engines just switch instantly.
  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = theme === "dark" ? "light" : "dark";
    const apply = () => {
      if (colorThemeMode()) {
        try {
          localStorage.setItem("drifie:theme", next);
        } catch {
          /* ignore */
        }
        applyColorTheme(DEFAULT_THEME);
      }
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

  // Live Tether: Jam room presence (green playing, amber host reconnecting,
  // grey paused) or a quiet grey "Not in a Jam" pill that opens the lobby.
  const tether: { name: string; detail: string | null; tone: TetherTone; to: string } = room
    ? {
        name: `JAM ${room.id}`,
        detail: hostDisconnected
          ? "Reconnecting."
          : room.isPlaying
            ? `${room.members.length} listening`
            : "Paused",
        tone: hostDisconnected ? "amber" : room.isPlaying ? "green" : "grey",
        to: `/jam/${room.id}`,
      }
    : { name: "Not in a Jam", detail: null, tone: "grey", to: "/jam" };

  const initial = ((room && myId ? room.members.find((m) => m.id === myId)?.name ?? myName : myName) || "G")
    .trim()
    .slice(0, 1)
    .toUpperCase() || "G";

  return (
    <header className="absolute top-0 inset-x-0 z-20 pt-[env(safe-area-inset-top)] pointer-events-none">
      <div className="relative h-[52px] px-4 flex items-center justify-between gap-3 [&_button]:pointer-events-auto">
        <span
          aria-hidden="true"
          className="absolute left-0 right-0 bottom-0 h-[0.5px] pointer-events-none"
          style={{ backgroundColor: "rgb(var(--hairline-rgb) / var(--hairline-a))", opacity: scrollOpacity }}
        />
        {title ? (
          <span
            aria-hidden="true"
            className="hidden md:block absolute left-[110px] right-[110px] text-center text-[17px] leading-[22px] font-semibold tracking-[-0.2px] text-ink-primary truncate pointer-events-none"
            style={{ opacity: scrollOpacity }}
          >
            {title}
          </span>
        ) : null}

        <div className="flex items-center pl-1 min-w-0 shrink">
          <button
            type="button"
            onClick={() => nav(tether.to)}
            className="tether-pill lg lg-btn min-w-0"
            title={room ? "Open jam room" : "Start or join a Jam"}
            aria-label={
              room
                ? `Jam room ${room.id}${tether.detail ? `, ${tether.detail}` : ""}`
                : "Not in a Jam, open the Jam lobby"
            }
          >
            <span
              className={`tether-dot ${tether.tone === "amber" ? "anim-tether-pulse" : ""}`}
              style={{ backgroundColor: DOT_COLOR[tether.tone] }}
            />
            <span className="tether-name">
              {tether.name}
              {tether.detail ? <span className="tether-detail">{`, ${tether.detail}`}</span> : null}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            className="btn-circle lg w-11 h-11 text-ink-primary"
            onClick={() => nav(room ? `/jam/${room.id}` : "/jam")}
            aria-label={room ? "Open jam room" : "Start or join a Jam"}
            title={room ? "Open jam room" : "Start or join a Jam"}
          >
            <GroupIcon className="text-[19px]" />
          </button>
          <button
            type="button"
            className="btn-circle lg w-11 h-11 text-ink-primary"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            <ContrastIcon className="w-[19px] h-[19px]" />
          </button>
          <button
            type="button"
            className="btn-circle w-11 h-11 bg-fill text-ink-primary text-[15px] font-semibold shrink-0 overflow-hidden"
            title={myName || "guest"}
            aria-label="Open your profile"
            onClick={() => nav("/profile")}
          >
            {avatar ? (
              <img src={avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

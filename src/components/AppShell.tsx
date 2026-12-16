import React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import NowPlayingBar from "./NowPlayingBar";
import MobileTabBar from "./MobileTabBar";
import { useJamStore } from "../lib/store";
import { passwordMatches } from "../lib/passwordHash";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Home",
  "/search": "Search",
  "/library": "Your Queue",
  "/jam": "Jam",
  "/artist": "Artist",
  "/profile": "Profile",
};

export default function AppShell() {
  const pathname = useLocation().pathname;
  const room = useJamStore((s) => s.room);
  const bindAudio = useJamStore((s) => s.bindAudio);

  // The single audio element lives here, always mounted. Routes that
  // change underneath us don't unmount it — playback survives.
  // One-time app password: asked on first launch after install;
  // once unlocked correctly it is remembered until the app data
  // is cleared / reinstalled.
  const [locked, setLocked] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem("drifie:unlocked") !== "1";
    } catch {
      return true;
    }
  });
  const [lockPw, setLockPw] = React.useState("");
  const [lockError, setLockError] = React.useState(false);
  const [lockAttempts, setLockAttempts] = React.useState(0);
  const unlock = () => {
    if (passwordMatches(lockPw)) {
      try {
        localStorage.setItem("drifie:unlocked", "1");
      } catch {
        /* ignore */
      }
      setLocked(false);
      setLockError(false);
      setLockPw("");
    } else {
      setLockError(true);
      setLockAttempts((a) => a + 1);
    }
  };

  // iOS builds get the Apple Music-style Liquid Glass theme layer
  // (html.platform-ios in index.css); Android/web stay as-is.
  React.useEffect(() => {
    if (Capacitor.getPlatform() === "ios") {
      document.documentElement.classList.add("platform-ios");
    }
  }, []);

  // Splash: disc logo scales in, holds briefly, then fades away.
  const [splashPhase, setSplashPhase] = React.useState<0 | 1 | 2>(0);
  React.useEffect(() => {
    const t1 = setTimeout(() => setSplashPhase(1), 950);
    const t2 = setTimeout(() => setSplashPhase(2), 1500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  React.useEffect(() => {
    if (audioRef.current) bindAudio(audioRef.current);
  }, [bindAudio]);

  // Android/system back button (native shell only): let the page
  // claim the press first (e.g. close the expanded player), and
  // only fall back to history-back / exit when nobody claims it.
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      const ev = new CustomEvent("drifie:native-back", { cancelable: true });
      const notPrevented = window.dispatchEvent(ev);
      if (notPrevented) {
        if (canGoBack) window.history.back();
        else void CapacitorApp.exitApp();
      }
    });
    return () => {
      void handle.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  let title = ROUTE_TITLES["/"] ?? "Home";
  for (const [prefix, t] of Object.entries(ROUTE_TITLES)) {
    if (pathname.startsWith(prefix) && prefix.length >= title.length) {
      title = t;
    }
  }
  if (pathname.startsWith("/jam/")) title = "Jam Room";

  return (
    <div className="relative h-full flex flex-col bg-transparent overflow-hidden">
      {/* Audio is in flow but zero-sized and invisible. position:fixed
          instead of absolute so it can't be pushed by any flex layout. */}
      <audio
        ref={audioRef}
        preload="auto"
        className="opacity-0 pointer-events-none fixed"
        style={{ width: 0, height: 0, top: 0, left: 0 }}
      />
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />
        <main className="relative flex-1 min-w-0 flex flex-col bg-transparent overflow-hidden">
          {/* Liquid Glass layout: the top bar and the bottom dock float
              over this scroller, so content passes underneath the glass.
              Padding keeps the first/last items clear of both. */}
          <TopBar title={title} />
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar pt-[calc(env(safe-area-inset-top)+52px)] sm:pt-[calc(env(safe-area-inset-top)+56px)] pb-[calc(env(safe-area-inset-bottom)+156px)] md:pb-6">
            <div key={pathname} className="max-w-7xl mx-auto w-full min-w-0 px-3 sm:px-6 pt-2 pb-6 sm:pb-8 anim-page-in">
              <Outlet />
            </div>
          </div>
        </main>
      </div>
      <div className="absolute md:static bottom-0 inset-x-0 z-20 flex flex-col pointer-events-none md:pointer-events-auto [&>*]:pointer-events-auto">
        <NowPlayingBar />
        <MobileTabBar />
      </div>
      {locked && (
        <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-white dark:bg-[#0b0b0f] px-6">
          <div
            className="anim-splash-in relative flex h-20 w-20 items-center justify-center rounded-full bg-black shadow-popover ring-1 ring-black/60 overflow-hidden"
            style={{
              backgroundImage:
                "repeating-radial-gradient(circle at center, #0a0a0d 0px, #0a0a0d 3px, #1b1b22 4px, #050507 6px)",
            }}
          >
            <span className="rounded-full bg-white/10 ring-1 ring-white/25 px-2 py-0.5 text-[10px] font-black italic text-white">
              drifie
            </span>
          </div>
          <div className="anim-splash-in text-center">
            <div className="text-[20px] font-black tracking-tight text-ink-primary">drifie locked</div>
            <div className="text-xs text-ink-secondary mt-0.5">Enter your password to open the app</div>
          </div>
          <form
            key={lockAttempts}
            className={`anim-splash-in flex w-full max-w-[320px] flex-col items-center gap-3 ${lockError ? "anim-shake" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              unlock();
            }}
          >
            <input
              type="password"
              value={lockPw}
              autoFocus
              onChange={(e) => {
                setLockPw(e.target.value);
                setLockError(false);
              }}
              placeholder="Password"
              aria-label="App password"
              className="search-pill h-12 w-full text-center text-base"
            />
            {lockError && <p className="text-xs font-semibold text-brand">Wrong password — try again</p>}
            <button
              type="submit"
              className="btn-pill-brand h-11 w-full rounded-full text-sm font-semibold active:opacity-60 transition"
            >
              Unlock
            </button>
          </form>
        </div>
      )}
      {splashPhase < 2 && (
        <div
          className={`fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-white dark:bg-[#0b0b0f] transition-opacity duration-500 ease-out ${
            splashPhase === 1 ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
          aria-hidden="true"
        >
          <div
            className="anim-splash-in relative flex h-28 w-28 items-center justify-center rounded-full bg-black shadow-popover ring-1 ring-black/60 overflow-hidden"
            style={{
              backgroundImage:
                "repeating-radial-gradient(circle at center, #0a0a0d 0px, #0a0a0d 3px, #1b1b22 4px, #050507 6px)",
            }}
          >
            <span className="rounded-full bg-white/10 ring-1 ring-white/25 px-2.5 py-1 text-[11px] font-black italic text-white shadow">
              drifie
            </span>
            <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black ring-2 ring-white/50" />
          </div>
          <div className="anim-splash-in text-center">
            <div className="text-[22px] font-black tracking-tight text-ink-primary">drifie</div>
            <div className="text-xs text-ink-secondary mt-0.5">your music, everywhere</div>
          </div>
        </div>
      )}
    </div>
  );
}
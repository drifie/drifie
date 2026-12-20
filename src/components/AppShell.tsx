import React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import NowPlayingBar from "./NowPlayingBar";
import MobileTabBar from "./MobileTabBar";
import GlassDefs from "./GlassDefs";
import AmbientField from "./AmbientField";
import { initGlassPointer } from "../lib/glassPointer";
import { initGlassTilt } from "../lib/glassTilt";
import { useJamStore } from "../lib/store";
import { passwordMatches } from "../lib/passwordHash";
import { useDock } from "../lib/dock";
import { startServerKeepAlive } from "../lib/socket";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Home",
  "/search": "Search",
  "/library": "Your Queue",
  "/jam": "Jam",
  "/artist": "Artist",
  "/profile": "Profile",
};

// Brand record used by the launch splash and the lock screen: grooved
// vinyl with a static light sheen, red label (matches the app icon)
// with the spindle hole in the exact centre, and a small white marker
// on the label so the spin is visible.
function BrandDisc({ size, spinning = true }: { size: number; spinning?: boolean }) {
  return (
    <div
      className="relative rounded-full"
      style={{
        width: size,
        height: size,
        background:
          "repeating-radial-gradient(circle at center, #08080a 0px, #08080a 2px, #17171c 3px, #060607 4.5px)",
        boxShadow: "0 0 0 1px rgba(255,255,255,0.07), 0 18px 44px rgba(0,0,0,0.45)",
      }}
    >
      <div className={`absolute inset-0 rounded-full ${spinning ? "anim-spin-disc" : ""}`}>
        {/* red label */}
        <div className="absolute inset-[31%] rounded-full bg-brand" style={{ boxShadow: "inset 0 0 0 2px rgba(0,0,0,0.18)" }}>
          <div className="absolute inset-[22%] rounded-full" style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.35)" }} />
          <span className="absolute left-1/2 top-[9%] h-[18%] w-[5%] -translate-x-1/2 rounded-full bg-white/90" />
        </div>
      </div>
      {/* static sheen: light stays put while the record turns */}
      <div
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background:
            "conic-gradient(from 215deg, transparent 0deg, rgba(255,255,255,0.13) 55deg, transparent 120deg, transparent 195deg, rgba(255,255,255,0.06) 250deg, transparent 310deg)",
        }}
      />
      {/* spindle hole */}
      <span
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black"
        style={{ width: Math.max(6, size * 0.07), height: Math.max(6, size * 0.07), boxShadow: "0 0 0 1.5px rgba(255,255,255,0.55)" }}
      />
    </div>
  );
}

// Bottom dock container. Subscribes to the dock store itself so the
// full-screen search does not re-render AppShell and the page. While
// search is open only the tab bar hides (MobileTabBar); the now-playing
// pill stays and the dock lifts above the search layer (z 45 > 40).
function DockWrap({ children }: { children: React.ReactNode }) {
  const searchOpen = useDock((s) => s.hidden);
  return (
    <div
      className="absolute bottom-0 inset-x-0 md:left-[240px] flex flex-col pointer-events-none"
      style={{ zIndex: searchOpen ? 45 : 20 }}
    >
      {children}
    </div>
  );
}

export default function AppShell() {
  const pathname = useLocation().pathname;
  const room = useJamStore((s) => s.room);
  const bindAudio = useJamStore((s) => s.bindAudio);

  // iOS 26 tab-bar minimise: scrolling down collapses the tab bar to a
  // single glass circle and drops the mini player into the same row;
  // scrolling up (or reaching the top) expands it again.
  // State lives in a tiny store (lib/dock) so scrolling never
  // re-renders AppShell / the page - only the two bars.
  const lastScrollRef = React.useRef(0);
  // Hysteresis: at most one collapse/expand per 350 ms, so small
  // direction wobbles while scrolling cannot restart the animation.
  const lastDockToggleRef = React.useRef(0);
  const onMainScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const y = e.currentTarget.scrollTop;
    const dy = y - lastScrollRef.current;
    lastScrollRef.current = y;
    const { min, setMin } = useDock.getState();
    // Phones only: the desktop player never collapses.
    if (window.innerWidth >= 768) {
      if (min) setMin(false);
      return;
    }
    const now = Date.now();
    const canToggle = now - lastDockToggleRef.current > 350;
    if (y < 24) {
      if (min) {
        setMin(false);
        lastDockToggleRef.current = now;
      }
    } else if (canToggle && dy > 6 && !min) {
      setMin(true);
      lastDockToggleRef.current = now;
    } else if (canToggle && dy < -10 && min) {
      setMin(false);
      lastDockToggleRef.current = now;
    }
  };
  React.useEffect(() => {
    useDock.getState().setMin(false);
    lastScrollRef.current = 0;
  }, [pathname]);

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
    const platform = Capacitor.getPlatform();
    const iosWeb =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (platform === "ios" || iosWeb) document.documentElement.classList.add("platform-ios");
    if (platform === "android" || /Android/i.test(navigator.userAgent)) {
      document.documentElement.classList.add("platform-android");
    }
  }, []);

  // Splash: disc logo scales in, holds briefly, then fades away.
  const [splashPhase, setSplashPhase] = React.useState<0 | 1 | 2>(0);
  React.useEffect(() => {
    const t1 = setTimeout(() => setSplashPhase(1), 1150);
    const t2 = setTimeout(() => setSplashPhase(2), 1650);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  React.useEffect(() => {
    if (audioRef.current) bindAudio(audioRef.current);
  }, [bindAudio]);
  // Keep the (free-tier) Jam server awake while the app is open.
  React.useEffect(() => {
    startServerKeepAlive();
  }, []);
  // Liquid Glass: highlight follows the cursor across glass surfaces.
  React.useEffect(() => initGlassPointer(), []);
  // Liquid Glass on phones: tilt moves the rim glow + highlight (gyro).
  React.useEffect(() => initGlassTilt(), []);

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
      {/* Liquid Glass: ambient artwork light + SVG prism filter defs. */}
      <AmbientField />
      <GlassDefs />
      {/* Audio is in flow but zero-sized and invisible. position:fixed
          instead of absolute so it can't be pushed by any flex layout. */}
      <audio
        ref={audioRef}
        preload="auto"
        className="opacity-0 pointer-events-none fixed"
        style={{ width: 0, height: 0, top: 0, left: 0 }}
      />
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />
        <main className="relative flex-1 min-w-0 flex flex-col bg-transparent overflow-hidden">
          {/* Liquid Glass layout: the top bar and the bottom dock float
              over this scroller, so content passes underneath the glass.
              Padding keeps the first/last items clear of both. */}
          <TopBar title={title} />
          <div onScroll={onMainScroll} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar pt-[calc(env(safe-area-inset-top)+52px)] sm:pt-[calc(env(safe-area-inset-top)+56px)] pb-[calc(env(safe-area-inset-bottom)+156px)] md:pb-28">
            <div key={pathname} className="max-w-7xl mx-auto w-full min-w-0 px-3 sm:px-6 pt-2 pb-6 sm:pb-8 anim-page-in">
              <Outlet />
            </div>
          </div>
        </main>
      </div>
      <DockWrap>
        <NowPlayingBar />
        <MobileTabBar />
      </DockWrap>
      {locked && (
        <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-[#f2f2f7] dark:bg-black px-6">
          <div className="anim-disc-intro">
            <BrandDisc size={84} />
          </div>
          <div className="anim-splash-text text-center">
            <div className="text-[22px] font-bold tracking-[-0.02em] text-ink-primary">drifie is locked</div>
            <div className="text-xs text-ink-secondary mt-0.5">Enter your password to open the app</div>
          </div>
          <form
            key={lockAttempts}
            className={`anim-splash-text flex w-full max-w-[320px] flex-col items-center gap-3 ${lockError ? "anim-shake" : ""}`}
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
              className="lg search-pill rounded-full h-12 w-full text-center text-base"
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
          className={`fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-[#f2f2f7] dark:bg-black transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            splashPhase === 1 ? "opacity-0 scale-[1.08] pointer-events-none" : "opacity-100"
          }`}
          aria-hidden="true"
        >
          <div className="anim-disc-intro">
            <BrandDisc size={132} />
          </div>
          <div className="anim-splash-text text-center">
            <div className="text-[30px] font-bold tracking-[-0.03em] text-ink-primary leading-none">drifie</div>
            <div className="text-[13px] text-ink-secondary mt-1.5">your music, everywhere</div>
          </div>
        </div>
      )}
    </div>
  );
}
import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import NowPlayingBar from "./NowPlayingBar";
import MobileTabBar from "./MobileTabBar";
import { useJamStore } from "../lib/store";
import { passwordMatches } from "../lib/passwordHash";
import { useDock } from "../lib/dock";
import { installSpringVars } from "../lib/motion";
import { morphDock, snapshotDock, type DockSnap } from "../lib/dockMorph";
import { hasNativeDock, onDockCommand, postDock } from "../lib/nativeDock";
import { postAppearance } from "../lib/themes";
import { SongActionsHost } from "./SongActions";
import NavStack from "./NavStack";
import { useSearchSession } from "./SearchScreen";
import { startServerKeepAlive } from "../lib/socket";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Listen Now",
  "/search": "Search",
  "/library": "Your Queue",
  "/jam": "Jam",
  "/artist": "Artist",
  "/album": "Album",
  "/profile": "Profile",
};

// Brand record used by the launch splash and the lock screen: grooved
// vinyl with a static light sheen, cobalt label (matches the app icon)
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
        {/* cobalt label */}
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
  const min = useDock((s) => s.min);
  const hasTrack = useDock((s) => s.hasTrack);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  // FLIP between dock shapes (pill <-> circles, expand <-> collapse): the
  // "before" snapshot is taken synchronously in the store subscription
  // (old DOM still committed), the "after" one in the layout effect once
  // React has flipped data-min / data-track.
  const beforeRef = React.useRef<{
    snap: DockSnap;
    state: { min: boolean; hasTrack: boolean };
  } | null>(null);
  React.useLayoutEffect(() => {
    return useDock.subscribe((st, prev) => {
      if (st.min === prev.min && st.hasTrack === prev.hasTrack) return;
      const wrap = wrapRef.current;
      if (!wrap) return;
      beforeRef.current = {
        snap: snapshotDock(wrap),
        state: { min: prev.min, hasTrack: prev.hasTrack },
      };
    });
  }, []);
  React.useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const b = beforeRef.current;
    if (!wrap || !b) return;
    beforeRef.current = null;
    const next = { min, hasTrack };
    if (next.min === b.state.min && next.hasTrack === b.state.hasTrack) return;
    morphDock(wrap, b.snap, snapshotDock(wrap), b.state, next);
  }, [min, hasTrack]);
  // Opening the full-screen search hides the tab bar: never leave the dock
  // stuck in its collapsed (circles) shape underneath.
  React.useEffect(() => {
    if (searchOpen) useDock.getState().setMin(false);
  }, [searchOpen]);
  return (
    <div
      ref={wrapRef}
      className="dock-wrap absolute bottom-0 inset-x-0 md:left-[240px] flex flex-col pointer-events-none"
      data-min={min ? "1" : "0"}
      data-track={hasTrack ? "1" : "0"}
      data-search={searchOpen ? "1" : "0"}
      style={{ zIndex: searchOpen ? 45 : 20 }}
    >
      {children}
    </div>
  );
}

export default function AppShell() {
  const pathname = useLocation().pathname;
  const navigate = useNavigate();
  const bindAudio = useJamStore((s) => s.bindAudio);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  // ---- Native SwiftUI dock bridge (iOS) ----------------------------------
  const nativeDock = useDock((s) => s.native);
  const dockMin = useDock((s) => s.min);
  const dockHidden = useDock((s) => s.hidden);
  const dockModal = useDock((s) => s.modal > 0);
  const dockHasTrack = useDock((s) => s.hasTrack);
  const activeTabIdx =
    pathname === "/"
      ? 0
      : pathname.startsWith("/search")
        ? 1
        : pathname.startsWith("/jam")
          ? 2
          : pathname.startsWith("/liked") || pathname.startsWith("/library")
            ? 3
            : -1;
  React.useLayoutEffect(() => {
    const activate = () => {
      useDock.getState().setNative(true);
      document.documentElement.classList.add("native-dock");
    };
    if (hasNativeDock()) {
      activate();
      return;
    }
    // The WKScriptMessageHandler can be registered a moment after the first
    // React render: poll briefly until window.webkit.messageHandlers.drifieDock exists.
    let tries = 0;
    const iv = window.setInterval(() => {
      tries++;
      if (hasNativeDock()) {
        window.clearInterval(iv);
        activate();
      } else if (tries > 40 || !(window as unknown as { webkit?: unknown }).webkit) {
        window.clearInterval(iv);
      }
    }, 150);
    return () => window.clearInterval(iv);
  }, []);
  // Open sheet: the web dock (browser / Android) steps aside too.
  React.useEffect(() => {
    document.documentElement.classList.toggle("dock-modal", dockModal);
  }, [dockModal]);
  // Colour theme + glass tint -> Swift as soon as the native dock is found.
  React.useEffect(() => {
    if (nativeDock) postAppearance();
  }, [nativeDock]);
  // Nav state -> Swift (active tab, collapsed, hidden, theme).
  React.useEffect(() => {
    if (!nativeDock) return;
    const theme = () => (document.documentElement.classList.contains("dark") ? "dark" : "light");
    postDock({ kind: "nav", activeTab: activeTabIdx, min: dockMin, hidden: dockHidden, modal: dockModal, hasTrack: dockHasTrack, theme: theme() });
  }, [nativeDock, activeTabIdx, dockMin, dockHidden, dockModal, dockHasTrack]);
  React.useEffect(() => {
    if (!nativeDock) return;
    const post = () =>
      postDock({ kind: "theme", theme: document.documentElement.classList.contains("dark") ? "dark" : "light" });
    const ob = new MutationObserver(post);
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => ob.disconnect();
  }, [nativeDock]);
  // Commands from Swift: tab navigation + player controls.
  React.useEffect(() => {
    if (!nativeDock) return;
    return onDockCommand((cmd) => {
      const type = cmd?.type;
      if (type === "searchbarAck") {
        useDock.getState().setNativeSearch(true);
        return;
      }
      if (type === "openSearch") {
        const path = window.location.pathname;
        if (path === "/" || path === "/search") useSearchSession.getState().openFrom(path === "/" ? "home" : "search");
        return;
      }
      if (type === "tab") {
        const idx = Number(cmd.index);
        const jam = useJamStore.getState().room;
        const routes = ["/", "/search", jam ? `/jam/${jam.id}` : "/jam", "/library"];
        useSearchSession.getState().close();
        const target = routes[idx];
        if (!target) return;
        useDock.getState().setMin(false);
        navigate(target);
        return;
      }
      const p = (window as unknown as { __drifieDockPlayer?: Record<string, (arg?: number) => void> }).__drifieDockPlayer;
      if (!p) return;
      if (type === "toggle") p.toggle?.();
      else if (type === "play") p.play?.();
      else if (type === "pause") p.pause?.();
      else if (type === "next") p.next?.();
      else if (type === "prev") p.prev?.();
      else if (type === "seek") p.seek?.(Number(cmd.ms));
      else if (type === "shuffle") p.shuffle?.();
      else if (type === "repeat") p.repeat?.();
      else if (type === "like") p.like?.();
      else if (type === "expand") useDock.getState().setMin(false);
    });
  }, [nativeDock, navigate]);

  // The dock never collapses in the PCRemote layout; reset any stale
  // minimise flag on navigation.
  React.useEffect(() => {
    useDock.getState().setMin(false);
  }, [pathname]);

  // Publish the SwiftUI-style spring curves as CSS custom properties and
  // observe the page scroller for the mobile dock morph: scrolling down
  // collapses the dock (labels hidden, mini-player merges into the tab
  // row), scrolling up or reaching the top expands it again. A 12pt
  // threshold keeps small jitter from flickering the bar.
  React.useEffect(() => {
    installSpringVars();
    const el = scrollRef.current;
    if (!el) return;
    let anchor = el.scrollTop;
    let raf = 0;
    const mobile = () => window.matchMedia("(max-width: 767px)").matches;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const st = useDock.getState();
        const y = el.scrollTop;
        // iOS 26 system tab bar: mirror the page scroll so the native bar
        // minimizes on scroll exactly like a native app.
        if (st.native) postDock({ kind: "scroll", y: Math.max(0, Math.round(y)) });
        if (!mobile() || st.hidden) {
          anchor = y;
          if (st.min) st.setMin(false);
          return;
        }
        const max = el.scrollHeight - el.clientHeight;
        if (y <= 4 || max <= 0) {
          anchor = y;
          st.setMin(false);
          return;
        }
        const dy = y - anchor;
        if (dy > 12) {
          anchor = y;
          st.setMin(true);
        } else if (dy < -12) {
          anchor = y;
          st.setMin(false);
        }
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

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

  // Platform classes are kept for any platform-specific CSS hooks.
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
    const t = setTimeout(() => startServerKeepAlive(), 2500);
    return () => clearTimeout(t);
  }, []);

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

  let title = ROUTE_TITLES["/"] ?? "Listen Now";
  for (const [prefix, t] of Object.entries(ROUTE_TITLES)) {
    if (pathname.startsWith(prefix) && prefix.length >= title.length) {
      title = t;
    }
  }
  if (pathname.startsWith("/jam/")) title = "Jam Room";

  return (
    <div className="relative h-full flex flex-col bg-canvas overflow-hidden">
      {/* Audio is in flow but zero-sized and invisible. position:fixed
          instead of absolute so it can't be pushed by any flex layout. */}
      <SongActionsHost />
      <audio
        ref={audioRef}
        preload="auto"
        className="opacity-0 pointer-events-none fixed"
        style={{ width: 0, height: 0, top: 0, left: 0 }}
      />
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />
        <main className="relative flex-1 min-w-0 flex flex-col bg-canvas overflow-hidden">
          {/* Floating chrome: the top bar and the bottom dock sit over this
              scroller, so content passes underneath the glass. Padding keeps
              the first/last items clear of both. */}
          {/* Library and pushed pages (artist, album, playlist): Apple Music
              header only (title + glass buttons), no app top bar. */}
          {!/^\/(library|artist|album|playlist)(\/|$)/.test(pathname) && <TopBar title={title} scrollRef={scrollRef} />}
          <div
            ref={scrollRef}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar pt-[calc(env(safe-area-inset-top)+52px)] pb-[calc(env(safe-area-inset-bottom)+156px)] md:pb-28"
          >
            <NavStack scrollRef={scrollRef} />
          </div>
        </main>
      </div>
      <DockWrap>
        <NowPlayingBar />
        <MobileTabBar />
      </DockWrap>
      {locked && (
        <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-canvas px-6">
          <div className="anim-disc-intro">
            <BrandDisc size={84} />
          </div>
          <div className="anim-splash-text text-center">
            <div className="text-[22px] leading-[28px] font-bold tracking-[-0.3px] text-ink-primary">drifie is locked</div>
            <div className="text-[13px] leading-[18px] text-ink-tertiary mt-1">Enter your password to open the app</div>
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
              className="field-fill !h-12 !rounded-[16px] text-center text-[17px]"
            />
            {lockError && (
              <p className="text-[13px] leading-[18px] font-medium" style={{ color: "rgb(var(--red-text))" }}>
                Wrong password — try again
              </p>
            )}
            <button type="submit" className="btn-pill btn-pill-brand h-12 w-full">
              Unlock
            </button>
          </form>
        </div>
      )}
      {splashPhase < 2 && (
        <div
          className={`fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-canvas transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            splashPhase === 1 ? "opacity-0 scale-[1.08] pointer-events-none" : "opacity-100"
          }`}
          aria-hidden="true"
        >
          <div className="anim-disc-intro">
            <BrandDisc size={132} />
          </div>
          <div className="anim-splash-text text-center">
            <div className="text-[30px] font-bold tracking-[-0.03em] text-ink-primary leading-none">drifie</div>
            <div className="text-[13px] leading-[18px] text-ink-tertiary mt-1.5">your music, everywhere</div>
          </div>
        </div>
      )}
    </div>
  );
}

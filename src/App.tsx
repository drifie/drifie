import { useCallback, useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { initGlassSpotlight } from "./glass/spot";
import { startKeepAlive } from "./core/socket";
import { applyTheme } from "./core/theme";
import { initGlassLight } from "./core/tilt";
import type { AppSettings } from "./core/types";
import { AlbumPage } from "./pages/Album";
import { ArtistPage } from "./pages/Artist";
import { HomePage } from "./pages/Home";
import { JamPage } from "./pages/Jam";
import { LibraryPage } from "./pages/Library";
import { PlaylistPage } from "./pages/Playlist";
import { ProfilePage } from "./pages/Profile";
import { SearchPage } from "./pages/Search";
import { initJam } from "./store/jam";
import { bootMusicStore, useMusicStore } from "./store/music";
import { LockScreen, SplashScreen } from "./components/Splash";

function applySettings(settings: AppSettings): void {
  document.documentElement.style.setProperty("--glass-tint", (settings.tint / 100).toFixed(2));
  applyTheme(settings.theme);
}

export default function App() {
  const [phase, setPhase] = useState<"splash" | "lock" | "app">("splash");

  useEffect(() => {
    bootMusicStore();
    const stopTilt = initGlassLight();
    const stopSpot = initGlassSpotlight();
    initJam();
    const stopAlive = startKeepAlive();

    applySettings(useMusicStore.getState().settings);
    const unsubscribe = useMusicStore.subscribe((state, prev) => {
      if (state.settings !== prev.settings) applySettings(state.settings);
      if (state.locked && !prev.locked) setPhase("lock");
    });

    const hasLock = !!useMusicStore.getState().settings.lockHash;
    const timer = window.setTimeout(() => setPhase(hasLock ? "lock" : "app"), 1750);

    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      stopTilt();
      stopSpot();
      stopAlive();
    };
  }, []);

  const unlocked = useCallback(() => setPhase("app"), []);

  if (phase === "splash") return <SplashScreen />;
  if (phase === "lock") return <LockScreen onUnlocked={unlocked} />;

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/jam" element={<JamPage />} />
          <Route path="/jam/:roomId" element={<JamPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/artist/:id" element={<ArtistPage />} />
          <Route path="/album/:id" element={<AlbumPage />} />
          <Route path="/playlist/:id" element={<PlaylistPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

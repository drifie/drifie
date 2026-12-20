import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AmbientBackdrop } from "./AmbientBackdrop";
import { MiniPlayer } from "./MiniPlayer";
import { Sidebar, TabBar } from "./Nav";
import { PlayerSheet } from "./PlayerSheet";
import { Toasts } from "./Toasts";

export function AppShell() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);

  return (
    <div className="app">
      <AmbientBackdrop />
      <div className="app__glare" aria-hidden="true" />
      <Sidebar />
      <div className="app__col">
        <main className="app__main" id="main">
          <Outlet />
        </main>
      </div>
      <MiniPlayer />
      <TabBar />
      <PlayerSheet />
      <Toasts />
    </div>
  );
}

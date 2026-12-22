import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import AppShell from "./components/AppShell";
import Home from "./pages/Home";
import JamLobby from "./pages/JamLobby";
import JamRoom from "./pages/JamRoom";
import LikedSongs from "./pages/LikedSongs";
import SearchPage from "./pages/SearchPage";
import ArtistPage from "./pages/ArtistPage";
import AlbumPage from "./pages/AlbumPage";
import ProfilePage from "./pages/ProfilePage";
import "./index.css";
import { applyGlassTint, loadGlassTint } from "./lib/glass";
import { applyColorTheme, loadColorTheme, DEFAULT_THEME } from "./lib/themes";

applyGlassTint(loadGlassTint());
// Restore the colour theme synchronously so the first frame is already themed.
{
  const savedTheme = loadColorTheme();
  if (savedTheme !== DEFAULT_THEME) applyColorTheme(savedTheme, false);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/library" element={<Home />} />
          <Route path="/liked" element={<LikedSongs />} />
          <Route path="/artist/:id" element={<ArtistPage />} />
          <Route path="/album/:id" element={<AlbumPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/jam" element={<JamLobby />} />
          <Route path="/jam/:roomId" element={<JamRoom />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
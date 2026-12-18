import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import {
  HomeIcon,
  SearchIcon,
  GroupIcon,
  PlusIcon,
  LibraryIcon,
  CrownIcon,
  PlayIcon,
  HeartIcon,
} from "./icons";

export default function Sidebar() {
  const nav = useNavigate();
  const personalQueue = useJamStore((s) => s.personalQueue);
  const personalIdx = useJamStore((s) => s.personalIdx);
  const liked = useJamStore((s) => s.liked);
  const room = useJamStore((s) => s.room);
  const myId = useJamStore((s) => s.myId);
  const myName = useJamStore((s) => s.myName);
  const myRole = useJamStore((s) => s.myRole);
  const isPlaying = useJamStore((s) =>
    s.room ? s.room.isPlaying : s.personalPlaying,
  );

  // "Jam" nav is smart: if you're in a room, jump straight back to it.
  // Otherwise the lobby.
  const jamTarget = room ? `/jam/${room.id}` : "/jam";

  return (
    <aside
      className="hidden md:flex flex-col gap-2 w-[240px] h-full p-2 shrink-0 bg-[#ebebef]/75 dark:bg-[#0c0c0f]/70 backdrop-blur-2xl border-r-[0.5px] border-black/[0.12] dark:border-white/[0.10]"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      {/* Primary nav */}
      <nav className="p-1 flex flex-col gap-0.5">
        <NavLink to="/" end className={({ isActive }) => (isActive ? "nav-item nav-item-active" : "nav-item")}>
          <HomeIcon className="text-xl" /> Home
        </NavLink>
        <NavLink to="/search" className={({ isActive }) => (isActive ? "nav-item nav-item-active" : "nav-item")}>
          <SearchIcon className="text-xl" /> Search
        </NavLink>
        <NavLink to={jamTarget} className={({ isActive }) => (isActive ? "nav-item nav-item-active" : "nav-item")}>
          <GroupIcon className="text-xl" />
          {room ? `Room ${room.id}` : "Jam"}
        </NavLink>
        <NavLink to="/liked" className={({ isActive }) => (isActive ? "nav-item nav-item-active" : "nav-item")}>
          <HeartIcon className="text-xl" /> Liked Songs
          {liked.length > 0 && (
            <span className="ml-auto text-xs font-medium text-ink-tertiary tabular-nums">{liked.length}</span>
          )}
        </NavLink>
      </nav>

      {/* Library / queue */}
      <div className="flex-1 min-h-0 flex flex-col border-t-[0.5px] border-black/[0.12] dark:border-white/[0.12] mt-1">
        <div className="flex items-center justify-between px-3 pt-3 pb-1">
          <NavLink
            to="/library"
            className={({ isActive }) => (isActive ? "nav-item nav-item-active !p-0" : "nav-item !p-0")}
          >
            <LibraryIcon className="text-xl" /> Your Queue
          </NavLink>
          <button
            className="btn-icon !p-1.5"
            title="Create room"
            onClick={() => nav("/jam")}
          >
            <PlusIcon className="text-base" />
          </button>
        </div>

        <div className="px-2 pb-2 overflow-y-auto flex-1 min-h-0">
          {!room && personalQueue.length === 0 && (
            <div className="px-3 py-6 text-center text-ink-secondary text-sm">
              <p className="font-semibold text-ink-primary mb-1">Songs you add will show up here</p>
              <p>Save tracks by tapping the + on any track.</p>
            </div>
          )}
          <ul className="space-y-1">
            {!room &&
              personalQueue.map((t, i) => (
                <li
                  key={`${t.id}-${i}`}
                  className="grid grid-cols-[auto_1fr] gap-3 items-center p-1.5 rounded-[8px] overflow-hidden hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="relative block w-10 h-10 rounded-[5px] overflow-hidden ring-[0.5px] ring-black/10 dark:ring-white/10 shrink-0 bg-black/5 dark:bg-white/10">
                    <img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{t.title}</div>
                    <div className="truncate text-xs text-ink-secondary">{t.artist}</div>
                  </div>
                </li>
              ))}
            {room && (
              <li className="mt-3">
                <button
                  onClick={() => nav(`/jam/${room.id}`)}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-[8px] bg-brand/10 hover:bg-brand/15 transition text-left"
                >
                  <div className="w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center shrink-0">
                    {isPlaying ? (
                      <span className="block w-2 h-2 rounded-full bg-white animate-pulse" />
                    ) : (
                      <CrownIcon className="text-base" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ink-primary text-sm truncate">
                      {myRole === "host" ? "Hosting" : "In a jam"}
                    </div>
                    <div className="text-xs text-ink-secondary truncate">
                      Room {room.id}
                    </div>
                  </div>
                </button>
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* "Now playing" mini-player indicator — persists across the app */}
      {(() => {
        const track = room
          ? room.queue.find((t) => t.id === room.currentTrackId) ?? null
          : // the song actually playing (personalIdx), not the first in the queue
            (personalIdx >= 0 ? personalQueue[personalIdx] : null) ?? null;
        if (!track) return null;
        return (
          <button
            // Same as tapping the mini player: open the full player.
            onClick={() => window.dispatchEvent(new CustomEvent("drifie:open-player"))}
            className="glass rounded-[10px] p-2 flex items-center gap-3 transition-opacity active:opacity-60 text-left"
            title="Open now playing"
          >
            <div className="relative w-12 h-12 rounded-[5px] overflow-hidden shrink-0">
              <img src={track.thumbnail} alt="" className="w-12 h-12 object-cover" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                <PlayIcon className="text-sm text-white" />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-ink-secondary font-medium">
                Now playing
              </div>
              <div className="truncate text-sm font-medium" title={track.title}>{track.title}</div>
              <div className="truncate text-xs text-ink-secondary" title={track.artist}>
                {track.artist}
              </div>
            </div>
          </button>
        );
      })()}
    </aside>
  );
}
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
      className="hidden md:flex flex-col w-[240px] h-full px-3 pb-3 shrink-0 bg-canvas"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      {/* Brand */}
      <div className="px-3 pt-1 pb-3">
        <div className="text-[22px] leading-[28px] font-bold tracking-[-0.3px] text-ink-primary">drifie</div>
        <div className="text-[12px] leading-[16px] text-ink-tertiary mt-0.5">listen together</div>
      </div>

      {/* Primary nav */}
      <nav className="flex flex-col gap-0.5">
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
        <NavLink to="/library" className={({ isActive }) => (isActive ? "nav-item nav-item-active" : "nav-item")}>
          <HeartIcon className="text-xl" /> Liked Songs
          {liked.length > 0 && (
            <span className="count-badge ml-auto">{liked.length}</span>
          )}
        </NavLink>
      </nav>

      {/* Library / queue */}
      <div className="flex-1 min-h-0 flex flex-col mt-3 pt-3 border-t-[0.5px] border-hairline">
        <div className="flex items-center justify-between pb-1">
          <NavLink
            to="/library"
            className={({ isActive }) =>
              `nav-item !h-9 !px-3 text-[15px] ${isActive ? "nav-item-active" : ""}`
            }
          >
            <LibraryIcon className="text-[20px]" /> Your Queue
          </NavLink>
          <button
            className="btn-circle w-9 h-9 bg-fill text-ink-primary shrink-0"
            title="Create room"
            aria-label="Create room"
            onClick={() => nav("/jam")}
          >
            <PlusIcon className="text-base" />
          </button>
        </div>

        <div className="pb-2 overflow-y-auto flex-1 min-h-0 no-scrollbar">
          {!room && personalQueue.length === 0 && (
            <div className="px-3 py-6 text-center">
              <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-fill text-ink-secondary">
                <LibraryIcon className="text-[20px]" />
              </div>
              <p className="text-[15px] leading-[20px] font-semibold text-ink-primary mb-1">
                Songs you add will show up here
              </p>
              <p className="text-[13px] leading-[18px] text-ink-secondary">
                Save tracks by tapping the + on any track.
              </p>
            </div>
          )}
          <ul className="space-y-0.5">
            {!room &&
              personalQueue.map((t, i) => (
                <li
                  key={`${t.id}-${i}`}
                  className="press grid grid-cols-[auto_1fr] gap-3 items-center p-2 rounded-[14px] cursor-pointer"
                >
                  <span className="thumb-36">
                    <img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[15px] leading-[20px] font-semibold tracking-[-0.2px] text-ink-primary">{t.title}</div>
                    <div className="truncate text-[13px] leading-[18px] text-ink-secondary">{t.artist}</div>
                  </div>
                </li>
              ))}
            {room && (
              <li className="mt-1">
                <button
                  onClick={() => nav(`/jam/${room.id}`)}
                  className="press w-full flex items-center gap-3 px-3 py-2.5 rounded-[16px] bg-[rgba(0,102,255,0.10)] text-left"
                >
                  <div className="w-9 h-9 rounded-full bg-accent text-white flex items-center justify-center shrink-0">
                    {isPlaying ? (
                      <span className="block w-2 h-2 rounded-full bg-white animate-pulse" />
                    ) : (
                      <CrownIcon className="text-base" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-accent-strong text-[15px] leading-[20px] truncate">
                      {myRole === "host" ? "Hosting" : "In a jam"}
                    </div>
                    <div className="text-[13px] leading-[18px] text-ink-secondary truncate">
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
            className="mt-2 w-full bg-surface rounded-[18px] p-2.5 flex items-center gap-3 text-left active:opacity-70 transition-opacity"
            title={`Open now playing${myName ? ` — ${myName}` : ""}`}
          >
            <div className="relative w-12 h-12 rounded-[8px] overflow-hidden shrink-0 bg-fill">
              <img src={track.thumbnail} alt="" className="w-12 h-12 object-cover" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                <PlayIcon className="text-sm text-white" />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] leading-[14px] text-ink-tertiary font-semibold">
                Now playing
              </div>
              <div className="truncate text-[15px] leading-[20px] font-semibold tracking-[-0.2px] text-ink-primary" title={track.title}>
                {track.title}
              </div>
              <div className="truncate text-[13px] leading-[18px] text-ink-secondary" title={track.artist}>
                {track.artist}
              </div>
            </div>
          </button>
        );
      })()}
    </aside>
  );
}

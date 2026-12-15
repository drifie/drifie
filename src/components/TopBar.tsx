import React from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { ChevronLeftIcon, ChevronRightIcon, GroupIcon } from "./icons";

export default function TopBar({ title }: { title: string }) {
  const nav = useNavigate();
  const room = useJamStore((s) => s.room);
  const myId = useJamStore((s) => s.myId);
  const myName = useJamStore((s) => s.myName);

  return (
    <header className="h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between shrink-0 sticky top-0 z-10 gap-2 bg-white/45 backdrop-blur-2xl backdrop-saturate-150 border-b border-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
      <div className="flex items-center gap-1 sm:gap-2 min-w-0">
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

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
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
            className="btn-pill-brand px-3.5 sm:px-5 h-9 text-xs sm:text-sm inline-flex items-center gap-1.5"
            onClick={() => nav("/jam")}
          >
            <GroupIcon className="text-sm" />
            <span className="hidden sm:inline">Start a Jam</span>
            <span className="sm:hidden">Jam</span>
          </button>
        )}
        <div
          className="w-8 h-8 rounded-full bg-brand text-white ring-2 ring-white/60 shadow-card flex items-center justify-center font-bold text-xs sm:text-sm shrink-0"
          title={myName || "guest"}
        >
          {(room && myId ? (room.members.find((m) => m.id === myId)?.name ?? myName) : myName ?? "G")
            .slice(0, 1)
            .toUpperCase()}
        </div>
      </div>
    </header>
  );
}
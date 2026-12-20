import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { apiOrigin } from "../lib/config";
import { searchJioSaavn } from "../lib/jiosaavn";
import { PlayIcon, PauseIcon, SkipNextIcon, HeartIcon, SearchIcon, LogoutIcon, CrownIcon, GroupIcon } from "../components/icons";

// Jam search row: tap plays (host jumps everyone to it), slide
// right adds to the queue without interrupting playback.
function JamQueueRow({
  t,
  index = 0,
  onTap,
  onSlide,
}: {
  t: any;
  index?: number;
  onTap: (t: any) => void;
  onSlide: (t: any) => void;
}) {
  const [offset, setOffset] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const startRef = React.useRef<{ x: number; y: number; disabled: boolean; maxDx: number } | null>(null);
  const swipedRef = React.useRef(false);

  const handleDown = (e: React.PointerEvent) => {
    startRef.current = { x: e.clientX, y: e.clientY, disabled: false, maxDx: 0 };
    swipedRef.current = false;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const handleMove = (e: React.PointerEvent) => {
    const s = startRef.current;
    if (!s || s.disabled) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dy) > 64 && Math.abs(dy) > Math.abs(dx) * 1.6) {
      s.disabled = true;
      setDragging(false);
      setOffset(0);
      return;
    }
    if (dx > 0) {
      s.maxDx = Math.max(s.maxDx, dx);
      setDragging(true);
      setOffset(Math.min(dx, 120));
    }
  };
  const handleEnd = (e: React.PointerEvent) => {
    const s = startRef.current;
    startRef.current = null;
    setDragging(false);
    if (s && !s.disabled && Math.max(s.maxDx, e.clientX - s.x) > 40) {
      swipedRef.current = true;
      onSlide(t);
    }
    setOffset(0);
  };

  return (
    <div
      className="relative overflow-hidden anim-rise-in"
      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
    >
      <div className="absolute inset-0 bg-accent text-white flex items-center pl-1.5 gap-1.5">
        <span className="text-lg leading-none font-bold">+</span>
        <span className="text-[13px] font-semibold">Queue</span>
      </div>
      <article
        style={{
          transform: `translateX(${offset}px)`,
          touchAction: "pan-y",
        }}
        className={`relative group bg-canvas flex items-center gap-3 min-h-[64px] py-[13px] press cursor-pointer ${
          dragging ? "" : "transition-transform duration-200"
        }`}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
        onClick={() => {
          if (swipedRef.current) {
            swipedRef.current = false;
            return;
          }
          onTap(t);
        }}
      >
        <span className="thumb-36"><img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" /></span>
        <div className="min-w-0 flex-1">
          <div className="row-title truncate" title={t.title}>
            {t.title}
          </div>
          <div className="row-sub truncate" title={t.artist}>
            {t.artist}
          </div>
        </div>
        <span className="row-meta shrink-0">
          {Math.floor((t.durationSec || 0) / 60)}:{((t.durationSec || 0) % 60).toString().padStart(2, "0")}
        </span>
        <span className="list-sep" aria-hidden="true" />
      </article>
    </div>
  );
}

export default function JamRoom() {
  const params = useParams<{ roomId: string }>();
  const nav = useNavigate();
  const room = useJamStore((s) => s.room);
  const hostDisconnected = useJamStore((s) => s.hostDisconnected);
  const myRole = useJamStore((s) => s.myRole);
  const myId = useJamStore((s) => s.myId);
  const myName = useJamStore((s) => s.myName);
  const audioRef = useJamStore((s) => s.audioRef);
  const leaveRoom = useJamStore((s) => s.leaveRoom);
  const joinRoom = useJamStore((s) => s.joinRoom);
  const play = useJamStore((s) => s.play);
  const pause = useJamStore((s) => s.pause);
  const next = useJamStore((s) => s.next);
  const seek = useJamStore((s) => s.seek);
  const addToQueue = useJamStore((s) => s.addToQueue);
  const jumpToTrack = useJamStore((s) => s.jumpToTrack);
  const moveInQueue = useJamStore((s) => s.moveInQueue);
  const removeFromQueue = useJamStore((s) => s.removeFromQueue);
  const renameMe = useJamStore((s) => s.renameMe);

  // Auto-join: if the user opens /jam/:roomId directly and isn't in that
  // room yet, join using whatever name we have stored.
  const [joinError, setJoinError] = React.useState<string | null>(null);
  const [startAt, setStartAt] = React.useState<number | null>(null);
  const [nowTick, setNowTick] = React.useState(Date.now());
  React.useEffect(() => {
    if (startAt == null) return;
    const id = setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      const a: any = audioRef;
      if (a && !a.paused) setStartAt(null);
      // Don't leave "Starting… 162s" stuck forever if the tap couldn't play.
      else if (now - startAt > 8000) setStartAt(null);
    }, 250);
    return () => clearInterval(id);
  }, [startAt, audioRef]);
  React.useEffect(() => {
    const id = params.roomId?.toUpperCase();
    if (!id) return;
    if (room && room.id === id) return;
    let cancelled = false;
    (async () => {
      try {
        await joinRoom(id, myName || "Guest");
      } catch (e: any) {
        if (!cancelled) setJoinError(e?.message ?? "Could not join");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params.roomId, room, myName, joinRoom]);

  const [q, setQ] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<any[]>([]);
  // The JamRoom timestamp everyone agrees on. We keep two: local audio
  // time (the host's actual player clock, slightly more accurate) and
  // room.positionMs (the server-anchored clock visible to everyone).
  const [audioDuration, setAudioDuration] = React.useState(0);
  // Smooth interpolation of room.positionMs between server updates.
  const [livePosMs, setLivePosMs] = React.useState(0);
  const lastServerTsRef = React.useRef<number>(Date.now());

  // Each time the server emits a new room snapshot, reset the extrapolation
  // baseline. Anything between snapshots is local-clock extrapolation.
  React.useEffect(() => {
    if (!room) return;
    lastServerTsRef.current = Date.now();
    setLivePosMs(room.positionMs);
  }, [room?.positionMs, room?.isPlaying]);
  const [copied, setCopied] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState("");
  const [editingName, setEditingName] = React.useState(false);
  const [confirmingLeave, setConfirmingLeave] = React.useState(false);
  // While the host is dragging the seeker, suppress live updates and
  // commit the seek only on release. Prevents audio stutter from
  // continuous re-buffering.
  const [seeking, setSeeking] = React.useState(false);
  const [seekPreview, setSeekPreview] = React.useState<number | null>(null);
  const commitSeek = (ms: number) => {
    if (audioRef) audioRef.currentTime = ms / 1000;
    seek(ms);
  };

  // One light ticker (was two 250 ms pollers re-rendering this whole
  // page ~8x/s, a big part of the host-phone lag). State only changes
  // when the displayed second or the duration actually changes.
  React.useEffect(() => {
    if (!room) return;
    let lastSec = -1;
    let lastDur = -1;
    const id = setInterval(() => {
      const elapsed = room.isPlaying ? Date.now() - lastServerTsRef.current : 0;
      const pos = room.positionMs + elapsed;
      const sec = Math.floor(pos / 1000);
      if (sec !== lastSec) {
        lastSec = sec;
        setLivePosMs(pos);
      }
      const d = audioRef && Number.isFinite(audioRef.duration) ? Math.round(audioRef.duration * 1000) : 0;
      if (d !== lastDur) {
        lastDur = d;
        setAudioDuration(d);
      }
    }, 250);
    return () => clearInterval(id);
  }, [room, audioRef]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Fallback for browsers without clipboard API.
      const ta = document.createElement("textarea");
      ta.value = window.location.href;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  // Pre-join name picker: if no saved name, ask before joining.
  if (!room && joinError) {
    return (
      <div className="empty-wrap">
        <div className="empty-icon">
          <GroupIcon className="text-[26px]" />
        </div>
        <p className="empty-title">Could not join</p>
        <p className="empty-msg" style={{ color: "rgb(var(--red-text))" }}>{joinError}</p>
        <button className="btn-pill btn-pill-brand h-11 px-6 mt-4" onClick={() => nav("/jam")}>
          Try again
        </button>
      </div>
    );
  }

  if (!room && !myName) {
    return (
      <div className="max-w-md">
        <h2 className="large-title">Joining {params.roomId}</h2>
        <p className="text-[14px] leading-[19px] text-ink-secondary -mt-2 mb-4">What's your name?</p>
        <input
          className="field-fill !h-12 !text-[17px]"
          autoFocus
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          placeholder="e.g. Avery"
        />
        <div className="mt-4 flex gap-2">
          <button
            className="btn-pill btn-pill-brand h-11 px-6"
            disabled={!nameDraft.trim()}
            onClick={async () => {
              const id = params.roomId?.toUpperCase();
              if (!id) return;
              try {
                await joinRoom(id, nameDraft.trim());
              } catch (e: any) {
                setJoinError(e?.message ?? "Could not join");
              }
            }}
          >
            Join
          </button>
          <button className="btn-pill btn-pill-secondary h-11 px-5" onClick={() => nav("/jam")}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="py-16 text-center">
        <div className="inline-block w-2 h-2 rounded-full bg-accent animate-pulse" />
        <p className="mt-4 text-[14px] text-ink-secondary">Joining room {params.roomId}…</p>
      </div>
    );
  }

  const currentTrack = room.queue.find((t) => t.id === room.currentTrackId) ?? null;
  const upcoming = room.queue.filter((t) => t.id !== room.currentTrackId);

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    // JioSaavn first, same as the main search: those tracks carry a
    // direct CDN stream URL, so they play in Jam even when the
    // Render backend cannot resolve YouTube streams. The backend
    // (YouTube) search is only the fallback when JioSaavn has
    // nothing for this query.
    try {
      const songs = await searchJioSaavn(q, 25);
      if (songs.length > 0) {
        setSearchResults(songs);
        return;
      }
    } catch {
      /* fall through to backend search */
    }
    const res = await fetch(`${apiOrigin()}/api/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    setSearchResults(data.tracks ?? []);
  }

  const dur = audioDuration || (currentTrack?.durationSec ?? 0) * 1000;
  const progress = dur > 0 ? Math.min(100, (livePosMs / dur) * 100) : 0;

  // Tap a search result: queue it and (as host) jump everyone to it.
  // Slide right: queue only, playback uninterrupted.
  const tapAddPlay = async (t: any) => {
    try {
      await addToQueue(t);
    } catch (e: any) {
      alert(e.message);
      return;
    }
    if (myRole === "host") void jumpToTrack(t.id);
  };
  const slideAdd = (t: any) => {
    void addToQueue(t).catch((e) => alert(e.message));
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden">
      {/* Big mobile-friendly audio gate. Mobile browsers block
          autoplay after the original click-handler window expires (~1s);
          after a page refresh or re-join the audio element is paused and
          no longer has the gesture. Show a prominent CTA so the user can
          start playback with a single tap. */}
      {room.isPlaying && audioRef?.paused && (
        <button
          onClick={() => {
            setStartAt(Date.now());
            const a: any = audioRef;
            if (!a) return;
            a.muted = false;
            // Audio was blocked (autoplay / fresh tab / refresh). Pick up at
            // the room's live position instead of restarting from an old
            // spot, then play. Desktop needs this gate too, not just mobile.
            try {
              if (Number.isFinite(livePosMs) && livePosMs > 0) a.currentTime = livePosMs / 1000;
            } catch {
              /* not seekable yet — the drift corrector catches up after play */
            }
            if (a.error) {
              const onReady = () => {
                a.play().catch(() => {});
                a.removeEventListener("canplay", onReady);
              };
              a.addEventListener("canplay", onReady);
              a.load();
            } else {
              a.play().catch(() => {});
            }
          }}
          className="mb-4 w-full bg-accent text-white rounded-[16px] px-4 py-3.5 font-semibold text-[15px] leading-[20px] flex items-center gap-3 press shadow-[0_6px_11px_rgba(40,36,30,0.08)]"
        >
          <PlayIcon className="text-xl shrink-0" />
          <span className="flex-1 text-left">
            {startAt != null
              ? `Starting… ${Math.max(0, Math.floor((nowTick - startAt) / 1000))}s — kuch seconds me awaz ayegi`
              : "Tap to hear the music"}
          </span>
        </button>
      )}

      {/* Share row — stacks on mobile so the long room code doesn't
          crowd the buttons out of view. */}
      <div className="bg-surface rounded-[22px] p-4 mb-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-baseline gap-3 min-w-0 sm:flex-1">
          <div className="text-[13px] leading-[18px] font-medium text-ink-secondary shrink-0">
            Code
          </div>
          <div
            className="text-[22px] sm:text-[26px] leading-[30px] font-bold tracking-[0.2em] text-ink-primary truncate"
            title={room.id}
          >
            {room.id}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            className="btn-pill btn-pill-brand h-9 px-4 !text-[15px] flex-1 sm:flex-initial"
            onClick={copyLink}
          >
            {copied ? "Link copied ✓" : "Copy invite link"}
          </button>

          <button
            className="chip chip-lg !bg-transparent text-ink-secondary"
            onClick={() => setConfirmingLeave(true)}
            aria-label="Leave jam"
          >
            <LogoutIcon className="text-base" /> Leave
          </button>
        </div>

      </div>

      {confirmingLeave && (
        <LeaveConfirmDialog
          roomId={room.id}
          onCancel={() => setConfirmingLeave(false)}
          onConfirm={() => {
            setConfirmingLeave(false);
            leaveRoom();
          }}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 sm:gap-6 min-w-0">
        {/* Left: now playing + search */}
        <div className="space-y-4 min-w-0">
          <div className="bg-surface rounded-[22px] p-4 sm:p-6 overflow-hidden">
            {currentTrack ? (
              <div className="flex flex-col sm:flex-row gap-3 sm:gap-5">
                <img
                  src={currentTrack.thumbnail}
                  alt=""
                  className="w-32 h-32 sm:w-36 sm:h-36 lg:w-44 lg:h-44 rounded-[14px] shadow-[0_12px_30px_rgba(40,36,30,0.18)] object-cover shrink-0 mx-auto sm:mx-0 bg-fill"
                />
                <div className="min-w-0 flex-1 max-w-md sm:max-w-lg flex flex-col justify-center sm:justify-end gap-1">
                  <div className="text-[11px] sm:text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-tertiary">
                    Now playing
                  </div>
                  <div
                    className="min-w-0 w-full text-[20px] sm:text-[22px] lg:text-[26px] leading-[1.2] font-bold tracking-[-0.3px] text-ink-primary truncate"
                    title={currentTrack.title}
                  >
                    {currentTrack.title}
                  </div>
                  <div
                    className="min-w-0 w-full text-ink-secondary text-[14px] sm:text-[15px] leading-[20px] truncate"
                    title={currentTrack.artist}
                  >
                    {currentTrack.artist}
                  </div>

                  {/* Seek — visible to everyone, host can drag, participants see live */}
                  <div className="mt-2 sm:mt-3 px-1">
                    <input
                      type="range"
                      className="spotify w-full"
                      min={0}
                      max={dur}
                      value={Math.min(seekPreview ?? livePosMs, dur)}
                      disabled={myRole !== "host"}
                      style={{
                        ["--track" as any]: `linear-gradient(to right, #0066FF ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%, rgba(120,120,128,0.3) ${seeking && seekPreview != null ? Math.min(100, (seekPreview / dur) * 100) : progress}%)`,
                      } as React.CSSProperties}
                      onPointerDown={() => {
                        if (myRole === "host") setSeeking(true);
                      }}
                      onChange={(e) => {
                        if (myRole !== "host") return;
                        setSeekPreview(Number(e.target.value));
                      }}
                      onPointerUp={() => {
                        if (myRole !== "host") return;
                        const ms = seekPreview ?? livePosMs;
                        commitSeek(ms);
                        setSeekPreview(null);
                        setSeeking(false);
                      }}
                      onPointerCancel={() => {
                        setSeekPreview(null);
                        setSeeking(false);
                      }}
                      onKeyDown={(e) => {
                        if (myRole !== "host") return;
                        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                          // Keyboard seek — commit immediately, no
                          // debounce needed.
                          const ms = livePosMs + (e.key === "ArrowLeft" ? -5000 : 5000);
                          commitSeek(Math.max(0, Math.min(dur, ms)));
                        }
                      }}
                    />
                    <div className="flex justify-between text-[12px] leading-[16px] text-ink-tertiary mt-1 tabular-nums">
                      <span>{fmt(seekPreview ?? livePosMs)}</span>
                      <span>{fmt(dur)}</span>
                    </div>
                    {myRole !== "host" && (
                      <p className="text-[12px] leading-[16px] text-ink-tertiary mt-1">Following the host's playback</p>
                    )}
                  </div>

                  {myRole === "host" ? (
                    <div className="mt-4 flex items-center gap-3">
                      <button
                        className="btn-circle btn-circle-lg !w-12 !h-12"
                        onClick={() => (room.isPlaying ? pause() : play())}
                        aria-label={room.isPlaying ? "Pause" : "Play"}
                      >
                        {room.isPlaying ? <PauseIcon className="text-xl" /> : <PlayIcon className="text-xl ml-0.5" />}
                      </button>
                      <button
                        className="btn-circle btn-circle-md !w-10 !h-10"
                        onClick={() => next()}
                        aria-label="Next"
                      >
                        <SkipNextIcon className="text-lg" />
                      </button>
                      <button className="btn-icon !p-2 text-ink-tertiary hover:text-accent-text ml-1" aria-label="Save">
                        <HeartIcon className="text-base" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-1">
                      <p className="text-[14px] leading-[19px] text-ink-secondary">
                        Only the host can control playback.
                      </p>
                      {hostDisconnected && (
                        <p className="text-[12px] leading-[16px] flex items-center gap-2 text-ink-secondary">
                          <span className="inline-block w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: "rgb(var(--amber))" }} />
                          Host disconnected — playback continuing. They'll reconnect automatically.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[15px] text-ink-secondary text-center py-12">
                Queue is empty. Add a track below to start the jam.
              </p>
            )}
          </div>

          {/* Add to queue */}
          <div className="bg-surface rounded-[22px] p-4 sm:p-6 overflow-hidden min-w-0">
            <h3 className="title-22 mb-3">Add to queue</h3>
            <form onSubmit={onSearch} className="search-pill mb-3 min-w-0">
              <SearchIcon className="text-ink-tertiary text-base shrink-0" />
              <input
                placeholder="Search YouTube..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="min-w-0"
              />
            </form>
            <p className="text-[12px] leading-[16px] text-ink-tertiary pb-1.5">
              Tap to play{myRole === "host" ? " for everyone" : ""}, slide right to add to queue.
            </p>
            <div className="max-h-80 overflow-y-auto overflow-x-hidden min-w-0 w-full no-scrollbar">
              {searchResults.map((t, i) => (
                <JamQueueRow key={t.id} t={t} index={i} onTap={tapAddPlay} onSlide={slideAdd} />
              ))}
            </div>
          </div>
        </div>

        {/* Right: members + queue */}
        <div className="space-y-4">
          <div className="bg-surface rounded-[22px] p-4 sm:p-5">
            <h3 className="text-[13px] leading-[18px] font-semibold text-ink-tertiary mb-3">
              People ({room.members.length})
            </h3>
            <ul className="space-y-2.5">
              {room.members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0 ${
                      m.role === "host" ? "bg-accent text-white" : "bg-fill text-ink-primary"
                    }`}
                  >
                    {m.name.slice(0, 1).toUpperCase()}
                  </div>
                  {m.id === myId && editingName ? (
                    <input
                      autoFocus
                      className="flex-1 min-w-0 bg-transparent border-b outline-none text-[15px] text-ink-primary pb-0.5"
                      style={{ borderColor: "rgb(var(--accent))" }}
                      defaultValue={myName}
                      maxLength={32}
                      onBlur={(e) => {
                        setEditingName(false);
                        const v = e.target.value.trim();
                        if (v && v !== myName) renameMe(v);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        if (e.key === "Escape") setEditingName(false);
                      }}
                    />
                  ) : (
                    <button
                      className={`min-w-0 truncate flex-1 text-left text-[15px] leading-[20px] font-medium text-ink-primary ${m.id === myId ? "hover:underline cursor-pointer" : ""}`}
                      onClick={() => {
                        if (m.id === myId) setEditingName(true);
                      }}
                      title={m.id === myId ? "Click to rename" : undefined}
                    >
                      {m.name}
                    </button>
                  )}
                  {m.role === "host" && (
                    <span
                      className="count-badge count-badge-accent gap-1 uppercase tracking-[0.04em] shrink-0"
                      title="Host — drives playback"
                    >
                      <CrownIcon className="text-[11px]" />
                      Host
                    </span>
                  )}
                  {m.id === myId && !editingName && (
                    <button
                      className="btn-icon !p-1 text-ink-tertiary hover:text-ink-primary shrink-0"
                      onClick={() => setEditingName(true)}
                      aria-label="Rename"
                      title="Rename"
                    >
                      ✎
                    </button>
                  )}
                  {m.id === myId && <span className="text-[12px] text-ink-tertiary shrink-0">you</span>}
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-surface rounded-[22px] p-4 sm:p-5">
            <h3 className="text-[13px] leading-[18px] font-semibold text-ink-tertiary mb-2">
              Queue
            </h3>
            <ol className="space-y-0.5">
              {room.queue.map((t, i) => {
                const isCurrent = t.id === currentTrack?.id;
                const isHostControl = !isCurrent && myRole === "host";
                return (
                  <li
                    key={`${t.id}-${i}`}
                    className={`group flex items-center gap-2 px-2 py-1.5 rounded-[12px] min-w-0 press ${
                      isCurrent ? "bg-[rgba(0,102,255,0.10)]" : ""
                    }`}
                  >
                    <span className="thumb-36"><img src={t.thumbnail} alt="" className="absolute inset-0 block h-full w-full object-cover" /></span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`truncate text-[14px] leading-[19px] font-semibold tracking-[-0.1px] ${isCurrent ? "text-accent-strong" : "text-ink-primary"}`}
                        title={t.title}
                      >
                        {t.title}
                      </div>
                      <div
                        className="truncate text-[13px] leading-[18px] text-ink-secondary"
                        title={t.artist}
                      >
                        {t.artist}
                      </div>
                    </div>
                    <span className="row-meta shrink-0">
                      {fmt((t.durationSec || 0) * 1000)}
                    </span>
                    {isCurrent ? (
                      <span className="text-accent-text text-xs shrink-0">▶</span>
                    ) : isHostControl ? (
                      <>
                        <button
                          className="opacity-0 group-hover:opacity-100 btn-icon !p-1 text-ink-tertiary hover:text-ink-primary shrink-0 disabled:opacity-20 disabled:cursor-not-allowed"
                          onClick={() => moveInQueue(t.id, "up")}
                          disabled={i <= 1}
                          aria-label={`Move ${t.title} up in queue`}
                          title="Move up"
                        >
                          ▲
                        </button>
                        <button
                          className="opacity-0 group-hover:opacity-100 btn-circle btn-circle-md !w-8 !h-8 shrink-0"
                          onClick={() => jumpToTrack(t.id)}
                          aria-label={`Play ${t.title} next`}
                          title="Play this track next"
                        >
                          <PlayIcon className="text-sm" />
                        </button>
                        <button
                          className="opacity-0 group-hover:opacity-100 btn-icon !p-1 text-ink-tertiary hover:text-ink-primary shrink-0"
                          onClick={() => removeFromQueue(t.id).catch((e) => alert(e.message))}
                          aria-label={`Remove ${t.title} from queue`}
                          title="Remove from queue"
                        >
                          ✕
                        </button>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

function fmt(ms: number) {
  if (!ms || !isFinite(ms)) return "0:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function LeaveConfirmDialog({
  roomId,
  onCancel,
  onConfirm,
}: {
  roomId: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  // Close on Escape.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      else if (e.key === "Enter") onConfirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, onConfirm]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--scrim)" }}
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-dialog-title"
    >
      <div
        className="bg-surface rounded-[22px] p-5 w-full max-w-[300px] shadow-[0_20px_50px_rgba(0,0,0,0.3)] anim-rise-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="leave-dialog-title" className="text-[20px] leading-[25px] font-bold tracking-[-0.3px] text-ink-primary mb-2">
          Leave this jam?
        </h2>
        <p className="text-ink-secondary text-[14px] leading-[19px] mb-6">
          You'll be removed from room <span className="font-mono text-ink-primary font-semibold">{roomId}</span>. The host keeps control — you can rejoin anytime with the code.
        </p>
        <div className="flex justify-end gap-2">
          <button
            className="btn-pill btn-pill-secondary h-10 px-5 !text-[15px]"
            onClick={onCancel}
            autoFocus
          >
            Cancel
          </button>
          <button
            className="btn-pill btn-pill-brand h-10 px-5 !text-[15px]"
            onClick={onConfirm}
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}

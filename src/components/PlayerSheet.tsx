import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { fetchLyrics } from "../core/api";
import { shareContent, copyText } from "../core/share";
import { formatTime } from "../core/storage";
import { sourceLabel } from "../core/format";
import { trackKey } from "../core/track";
import type { LyricsResult, Track } from "../core/types";
import { useJamStore } from "../store/jam";
import { useMusicStore } from "../store/music";
import { Icon } from "./Icons";
import { Artwork, Equalizer, SourceBadge, Spinner } from "./ui";
import { Tonearm, VinylDisc } from "./Vinyl";

type Panel = "none" | "lyrics" | "queue";

interface LyricsState {
  key: string;
  status: "idle" | "loading" | "done" | "error";
  data: LyricsResult | null;
}

export function PlayerSheet() {
  const open = useMusicStore((s) => s.playerOpen);
  const track = useMusicStore((s) => s.queue[s.index] ?? null);
  if (!open || !track) return null;
  return <PlayerSheetInner track={track} />;
}

function PlayerSheetInner({ track }: { track: Track }) {
  const queue = useMusicStore((s) => s.queue);
  const index = useMusicStore((s) => s.index);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const isBuffering = useMusicStore((s) => s.isBuffering);
  const positionMs = useMusicStore((s) => s.positionMs);
  const durationMs = useMusicStore((s) => s.durationMs);
  const error = useMusicStore((s) => s.error);
  const shuffle = useMusicStore((s) => s.shuffle);
  const repeat = useMusicStore((s) => s.repeat);
  const jamMode = useMusicStore((s) => s.jamMode);
  const jamRoomId = useMusicStore((s) => s.jamRoomId);
  const offlineEntry = useMusicStore((s) => s.downloads.find((d) => d.id === trackKey(track)) ?? null);
  const busy = useMusicStore((s) => s.busyDownloads[trackKey(track)]);

  const tkey = trackKey(track);
  const liked = useMusicStore((s) => !!s.liked[tkey]);
  const isListener = jamMode === "listener";
  const isJamHost = jamMode === "host";
  const inJam = jamMode !== "none";

  const [vinyl, setVinyl] = useState(false);
  const [panel, setPanel] = useState<Panel>("none");
  const [dragMs, setDragMs] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);
  const [lyrics, setLyrics] = useState<LyricsState>({ key: "", status: "idle", data: null });
  const lyricsBoxRef = useRef<HTMLDivElement | null>(null);
  const lineEls = useRef<Array<HTMLParagraphElement | null>>([]);
  const touchStartY = useRef<number | null>(null);

  const close = useCallback(() => useMusicStore.getState().setPlayerOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === " " && (e.target as HTMLElement | null)?.tagName !== "INPUT" && (e.target as HTMLElement | null)?.tagName !== "BUTTON") {
        e.preventDefault();
        const st = useMusicStore.getState();
        if (st.jamMode === "listener") return;
        if (st.jamMode === "host") {
          if (st.isPlaying) void useJamStore.getState().hostPause();
          else void useJamStore.getState().hostPlay();
        } else st.togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // Lock body scroll while the sheet is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Fetch lyrics lazily when the lyrics panel is opened for this track
  useEffect(() => {
    if (panel !== "lyrics") return;
    if (lyrics.key === tkey && lyrics.status !== "idle") return;
    let cancelled = false;
    setLyrics({ key: tkey, status: "loading", data: null });
    fetchLyrics(track)
      .then((res) => {
        if (cancelled) return;
        setLyrics({ key: tkey, status: res.lines.length ? "done" : "error", data: res.lines.length ? res : null });
      })
      .catch(() => {
        if (!cancelled) setLyrics({ key: tkey, status: "error", data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [panel, tkey, track, lyrics.key, lyrics.status]);

  const lines = lyrics.key === tkey && lyrics.data ? lyrics.data.lines : [];
  const synced = lyrics.key === tkey && !!lyrics.data?.synced;

  const activeIdx = useMemo(() => {
    if (!lines.length || !synced) return -1;
    let idx = -1;
    const t = positionMs + 120;
    for (let i = 0; i < lines.length; i++) {
      const at = lines[i].timeMs;
      if (at != null && at <= t) idx = i;
      else if (at != null && at > t) break;
    }
    return idx;
  }, [lines, synced, positionMs]);

  useEffect(() => {
    if (panel !== "lyrics" || activeIdx < 0 || !synced) return;
    const box = lyricsBoxRef.current;
    const el = lineEls.current[activeIdx];
    if (!box || !el) return;
    const top = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
    try {
      box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } catch {
      box.scrollTop = Math.max(0, top);
    }
  }, [activeIdx, panel, synced, lyrics.key]);

  const dur = Math.max(1, durationMs || (track.durationSec || 0) * 1000);
  const shownMs = Math.min(dragMs ?? positionMs, dur);
  const pct = Math.max(0, Math.min(100, (shownMs / dur) * 100));

  const togglePlay = () => {
    if (isListener) return;
    if (isJamHost) {
      if (useMusicStore.getState().isPlaying) void useJamStore.getState().hostPause();
      else void useJamStore.getState().hostPlay();
    } else {
      useMusicStore.getState().togglePlay();
    }
  };
  const goNext = () => {
    if (isListener) return;
    if (isJamHost) void useJamStore.getState().hostNext();
    else useMusicStore.getState().nextTrack();
  };
  const goPrev = () => {
    if (isListener) return;
    if (isJamHost) {
      const st = useMusicStore.getState();
      if (st.positionMs > 3000 || st.index === 0) void useJamStore.getState().hostSeekMs(0);
      else void useJamStore.getState().hostSeekMs(0);
    } else {
      useMusicStore.getState().prevTrack();
    }
  };

  const onSeekChange = (value: number) => {
    if (isListener) return;
    dragRef.current = value;
    setDragMs(value);
  };
  const commitSeek = () => {
    const val = dragRef.current;
    if (val == null || isListener) return;
    dragRef.current = null;
    setDragMs(null);
    if (isJamHost) void useJamStore.getState().hostSeekMs(val);
    else useMusicStore.getState().seekTo(val);
  };

  const handleLike = () => useMusicStore.getState().toggleLike(track);

  const handleDownload = () => {
    if (busy === "working") return;
    if (offlineEntry) void useMusicStore.getState().removeDownload(offlineEntry.id);
    else void useMusicStore.getState().downloadTrack(track);
  };

  const handleShare = async () => {
    const text = "Listening to " + track.title + " by " + track.artist + " on drifie";
    const ok = await shareContent({ title: track.title, text });
    if (!ok) {
      const copied = await copyText(text);
      useMusicStore.getState().pushToast(copied ? "Track info copied" : "Couldn't share", copied ? "success" : "error");
    }
  };

  const onTopPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") touchStartY.current = e.clientY;
  };
  const onTopPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" && touchStartY.current != null) {
      const dy = e.clientY - touchStartY.current;
      touchStartY.current = null;
      if (dy > 70) close();
    }
  };

  const jamCode = jamRoomId ?? useJamStore.getState().room?.id ?? "";

  return (
    <div className="player-layer" role="dialog" aria-modal="true" aria-label={"Now playing: " + track.title}>
      <div className="player" data-jam={inJam ? jamMode : "none"}>
        <div className="player__top" onPointerDown={onTopPointerDown} onPointerUp={onTopPointerUp}>
          <button type="button" className="icon-btn glass glass--clear glass-spot player__collapse" onClick={close} aria-label="Minimize player">
            <Icon name="chevronDown" size={22} />
          </button>
          <div className="player__top-mid">
            <span className="eyebrow">
              {inJam ? (isJamHost ? "Hosting jam" : "Listening in jam") + (jamCode ? " · " + jamCode : "") : "Now playing"}
            </span>
          </div>
          <button type="button" className="icon-btn glass glass--clear glass-spot" onClick={handleShare} aria-label="Share track">
            <Icon name="share" size={20} />
          </button>
        </div>

        <div className="player__body">
          <div className="player__visual">
            <div className={"stage" + (vinyl ? " is-vinyl" : "")}>
              <div className="stage__vinyl">
                <VinylDisc spinning={isPlaying} />
              </div>
              <button
                type="button"
                className={"stage__cover" + (isPlaying ? " is-playing" : "")}
                onClick={() => setVinyl((v) => !v)}
                aria-label={vinyl ? "Show cover art" : "Show spinning vinyl"}
              >
                <Artwork src={track.thumbnail} alt={track.title + " cover art"} eager />
                <span className="stage__hint">
                  <Icon name="disc" size={14} />
                  {vinyl ? "Cover" : "Vinyl"}
                </span>
              </button>
              <Tonearm className="stage__tonearm" />
            </div>
            {error && (
              <div className="player__error glass glass--thin" role="alert">
                <span>{error}</span>
                {!isListener && (
                  <button type="button" className="btn btn--tiny" onClick={togglePlay}>
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="player__info">
            <div className="player__heading">
              <div className="player__titles">
                <h2 className="player__title">{track.title}</h2>
                <p className="player__artist">{track.artist}</p>
                <div className="player__badges">
                  {track.source === "local" ? (
                    <span className="src-badge src-badge--local">{track.quality || "Offline MP3"}</span>
                  ) : (
                    <SourceBadge track={track} />
                  )}
                  {offlineEntry && track.source !== "local" && <span className="src-badge src-badge--local">Saved offline</span>}
                  {inJam && (
                    <span className={"jam-pill" + (isJamHost ? " jam-pill--host" : "")}>
                      <Icon name={isJamHost ? "crown" : "live"} size={13} />
                      {isJamHost ? "You're hosting" : "Synced live"}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className={"like-big glass glass--clear glass-spot" + (liked ? " is-liked" : "")}
                onClick={handleLike}
                aria-label={liked ? "Remove from Liked Songs" : "Add to Liked Songs"}
                aria-pressed={liked}
              >
                <Icon name="heart" size={23} filled={liked} />
              </button>
            </div>

            <div className="seek">
              <input
                type="range"
                className="seek__input"
                min={0}
                max={Math.round(dur)}
                step={250}
                value={Math.round(shownMs)}
                onChange={(e) => onSeekChange(Number(e.target.value))}
                onPointerUp={commitSeek}
                onTouchEnd={commitSeek}
                onKeyUp={commitSeek}
                onBlur={commitSeek}
                disabled={isListener}
                aria-label="Seek position"
                aria-valuetext={formatTime(shownMs) + " of " + formatTime(dur)}
                style={{ "--pct": pct + "%" } as CSSProperties}
              />
              <div className="seek__times">
                <span>{formatTime(shownMs)}</span>
                <span>{isPlaying ? "Playing" : "Paused"}{dragMs != null ? " · release to seek" : ""}</span>
                <span>-{formatTime(Math.max(0, dur - shownMs))}</span>
              </div>
            </div>

            {isListener ? (
              <div className="transport__live glass glass--thin">
                <span className="live-dot" />
                <span>Playback is controlled by the host. You're in sync.</span>
              </div>
            ) : (
              <div className="transport">
                <button
                  type="button"
                  className={"ctrl ctrl--small" + (shuffle && !inJam ? " is-active" : "")}
                  onClick={() => !inJam && useMusicStore.getState().setShuffle(!shuffle)}
                  disabled={inJam}
                  aria-label="Shuffle"
                  aria-pressed={shuffle}
                >
                  <Icon name="shuffle" size={20} />
                </button>
                <button type="button" className="ctrl" onClick={goPrev} aria-label="Previous track">
                  <Icon name="prev" size={26} />
                </button>
                <button type="button" className="ctrl ctrl--main glass glass--accent glass-spot" onClick={togglePlay} aria-label={isPlaying ? "Pause" : "Play"}>
                  {isBuffering && !isPlaying ? <Spinner size={26} /> : <Icon name={isPlaying ? "pause" : "play"} size={32} />}
                </button>
                <button type="button" className="ctrl" onClick={goNext} aria-label="Next track">
                  <Icon name="next" size={26} />
                </button>
                <button
                  type="button"
                  className={"ctrl ctrl--small" + (repeat !== "off" && !inJam ? " is-active" : "")}
                  onClick={() => !inJam && useMusicStore.getState().cycleRepeat()}
                  disabled={inJam}
                  aria-label={"Repeat: " + repeat}
                  aria-pressed={repeat !== "off"}
                >
                  <Icon name="repeat" size={20} />
                  {repeat === "one" && <span className="ctrl__badge">1</span>}
                </button>
              </div>
            )}

            <div className="player__tabs glass glass--thin">
              <button
                type="button"
                className={"ptab" + (panel === "lyrics" ? " is-active" : "")}
                onClick={() => setPanel((p) => (p === "lyrics" ? "none" : "lyrics"))}
                aria-pressed={panel === "lyrics"}
              >
                <Icon name="lyrics" size={18} />
                <span>Lyrics</span>
              </button>
              <button
                type="button"
                className={"ptab" + (panel === "queue" ? " is-active" : "")}
                onClick={() => setPanel((p) => (p === "queue" ? "none" : "queue"))}
                aria-pressed={panel === "queue"}
              >
                <Icon name="queue" size={18} />
                <span>Up next</span>
                <span className="ptab__count">{queue.length}</span>
              </button>
              <button
                type="button"
                className={"ptab" + (offlineEntry ? " is-on" : "")}
                onClick={handleDownload}
                aria-pressed={!!offlineEntry}
                aria-label={offlineEntry ? "Remove offline download" : "Save for offline"}
              >
                {busy === "working" ? <Spinner size={16} /> : <Icon name={offlineEntry ? "check" : "download"} size={18} />}
                <span>{offlineEntry ? "Saved" : "Save"}</span>
              </button>
            </div>

            {panel === "lyrics" && (
              <div className="lyrics glass glass--thin" ref={lyricsBoxRef}>
                {(lyrics.key !== tkey || lyrics.status === "loading" || lyrics.status === "idle") && (
                  <div className="lyrics__state">
                    <Spinner size={20} />
                    <span>Finding lyrics…</span>
                  </div>
                )}
                {lyrics.key === tkey && lyrics.status === "error" && (
                  <div className="lyrics__state">
                    <Icon name="lyrics" size={22} />
                    <span>No lyrics found for this track</span>
                  </div>
                )}
                {lyrics.key === tkey && lyrics.status === "done" && (
                  <div className={"lyrics__lines" + (synced ? " is-synced" : "")}>
                    {!synced && <div className="lyrics__note">Plain lyrics · not time-synced</div>}
                    {lines.map((line, i) => (
                      <p
                        key={i}
                        ref={(el) => {
                          lineEls.current[i] = el;
                        }}
                        className={
                          "lyrics__line" +
                          (synced && i === activeIdx ? " is-active" : "") +
                          (synced && activeIdx >= 0 && i < activeIdx ? " is-past" : "")
                        }
                      >
                        {line.text}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {panel === "queue" && (
              <div className="pqueue glass glass--thin">
                {queue.length === 0 ? (
                  <div className="lyrics__state">Queue is empty</div>
                ) : (
                  queue.map((t, i) => {
                    const isCur = i === index;
                    const key = trackKey(t) + ":" + i;
                    const canJump = !isListener && !isCur;
                    const onJump = () => {
                      if (!canJump) return;
                      if (isJamHost) void useJamStore.getState().hostJump(t.id);
                      else useMusicStore.getState().jumpTo(i);
                    };
                    return (
                      <div key={key} className={"pqueue__row" + (isCur ? " is-current" : "")}>
                        <button type="button" className="pqueue__main" onClick={onJump} disabled={!canJump} aria-label={"Play " + t.title}>
                          <span className="pqueue__idx">{isCur ? <Equalizer playing={isPlaying} /> : i + 1}</span>
                          <Artwork className="pqueue__art" src={t.thumbnail} alt="" />
                          <span className="pqueue__meta">
                            <span className="pqueue__title">{t.title}</span>
                            <span className="pqueue__sub">{t.artist}</span>
                          </span>
                          {isCur && <span className="pqueue__now">Now</span>}
                        </button>
                        {!isListener && (
                          <div className="pqueue__actions">
                            {isJamHost ? (
                              <>
                                <button
                                  type="button"
                                  className="row-btn"
                                  disabled={i <= 1}
                                  onClick={() => void useJamStore.getState().hostMove(t.id, "up")}
                                  aria-label="Move up"
                                >
                                  <Icon name="arrowUp" size={16} />
                                </button>
                                <button
                                  type="button"
                                  className="row-btn"
                                  disabled={i === 0 || i >= queue.length - 1}
                                  onClick={() => void useJamStore.getState().hostMove(t.id, "down")}
                                  aria-label="Move down"
                                >
                                  <Icon name="arrowDown" size={16} />
                                </button>
                                <button
                                  type="button"
                                  className="row-btn row-btn--danger"
                                  disabled={i === 0}
                                  onClick={() => void useJamStore.getState().hostRemove(t.id)}
                                  aria-label="Remove from jam queue"
                                >
                                  <Icon name="x" size={16} />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="row-btn"
                                  disabled={i <= index + 1}
                                  onClick={() => useMusicStore.getState().moveQueueItem(i, i - 1)}
                                  aria-label="Move up"
                                >
                                  <Icon name="arrowUp" size={16} />
                                </button>
                                <button
                                  type="button"
                                  className="row-btn"
                                  disabled={i >= queue.length - 1}
                                  onClick={() => useMusicStore.getState().moveQueueItem(i, i + 1)}
                                  aria-label="Move down"
                                >
                                  <Icon name="arrowDown" size={16} />
                                </button>
                                <button
                                  type="button"
                                  className="row-btn row-btn--danger"
                                  onClick={() => useMusicStore.getState().removeFromQueue(i)}
                                  aria-label="Remove from queue"
                                >
                                  <Icon name="x" size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

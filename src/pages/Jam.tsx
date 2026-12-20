import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icons";
import { Artwork, EmptyState, PageHeader, SectionHeader, Spinner } from "../components/ui";
import { apiBase } from "../core/config";
import { searchSongs } from "../core/jiosaavn";
import { copyText } from "../core/share";
import { formatTime } from "../core/storage";
import { trackKey } from "../core/track";
import type { Member, Track } from "../core/types";
import { readStore } from "../core/storage";
import { roomPositionMs, useJamStore } from "../store/jam";
import { likedList, useMusicStore, type LikedEntry } from "../store/music";

// ---------------------------------------------------------------------------
// Server wake helper (free hosts sleep after a quiet spell)
// ---------------------------------------------------------------------------
async function pingHealth(ms: number): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(apiBase() + "/api/health", { signal: ctrl.signal, cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

async function wakeServer(onWaking: (w: boolean) => void): Promise<boolean> {
  const deadline = Date.now() + 75_000;
  const wakeTimer = window.setTimeout(() => onWaking(true), 2500);
  try {
    while (Date.now() < deadline) {
      if (await pingHealth(Math.min(25_000, Math.max(2000, deadline - Date.now())))) return true;
      await new Promise((r) => window.setTimeout(r, 1500));
    }
    return false;
  } finally {
    window.clearTimeout(wakeTimer);
    onWaking(false);
  }
}

export function JamPage() {
  const { roomId } = useParams<{ roomId?: string }>();
  if (roomId) return <JamRoom roomId={roomId.toUpperCase()} />;
  return <JamLobby />;
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
function JamLobby() {
  const navigate = useNavigate();
  const profile = useMusicStore((s) => s.profile);
  const room = useJamStore((s) => s.room);
  const recent = useJamStore((s) => s.recentRoom);
  const keepRecent = useMemo(() => recent ?? readStore<string | null>("jam.recent", null), [recent]);
  const [name, setName] = useState(profile.name || "Listener");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [waking, setWaking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const cleanName = () => {
    const n = name.trim().slice(0, 32) || "Guest";
    useMusicStore.getState().updateProfile({ name: n });
    return n;
  };

  const onCreate = async () => {
    if (busy) return;
    setBusy("create");
    setErr(null);
    try {
      const awake = await wakeServer(setWaking);
      if (!awake) throw new Error("Jam server didn't wake up. Check your connection and try again.");
      const id = await useJamStore.getState().createRoom(cleanName());
      if (id) navigate("/jam/" + id);
      else setErr(useJamStore.getState().error ?? "Couldn't create a room");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't create a room");
    } finally {
      setBusy(null);
    }
  };

  const onJoin = async () => {
    if (busy) return;
    const roomCode = code.trim().toUpperCase();
    if (roomCode.length < 4) {
      setErr("Enter the room code the host shared with you");
      return;
    }
    setBusy("join");
    setErr(null);
    try {
      const awake = await wakeServer(setWaking);
      if (!awake) throw new Error("Jam server didn't wake up. Check your connection and try again.");
      const ok = await useJamStore.getState().joinRoom(roomCode, cleanName());
      if (ok) navigate("/jam/" + roomCode);
      else setErr(useJamStore.getState().error ?? "Room not found");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't join that room");
    } finally {
      setBusy(null);
    }
  };

  if (room) {
    return (
      <div className="page">
        <PageHeader eyebrow="Jam" title="You're in a jam" subtitle="One host drives playback and everyone else hears it in sync." />
        <div className="jam-active glass glass--thick glass-spot">
          <div className="jam-active__art">
            <Artwork src={room.queue[0]?.thumbnail} alt="" />
          </div>
          <div className="jam-active__text">
            <div className="eyebrow">Room code</div>
            <div className="jam-code">{room.id}</div>
            <p className="jam-active__sub">
              {room.members.length} {room.members.length === 1 ? "listener" : "listeners"} · {room.queue.length}{" "}
              {room.queue.length === 1 ? "track" : "tracks"} in queue
            </p>
          </div>
          <div className="jam-active__actions">
            <button type="button" className="btn btn--accent" onClick={() => navigate("/jam/" + room.id)}>
              <Icon name="live" size={17} />
              <span>Return to room</span>
            </button>
            <button type="button" className="btn btn--glass" onClick={() => useJamStore.getState().leaveRoom()}>
              <Icon name="logout" size={17} />
              <span>Leave</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Jam"
        title="Listen together, in sync"
        subtitle="One host presses play, everyone else follows. Anyone in the room can add songs to the shared queue."
      />

      <div className="jam-form glass glass--thick glass-spot">
        <label className="field-label" htmlFor="jam-name">Your display name</label>
        <input
          id="jam-name"
          className="field-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={32}
          placeholder="e.g. Aarav"
          autoComplete="off"
        />
        {keepRecent && (
          <button
            type="button"
            className="rejoin glass glass--clear glass-spot"
            onClick={() => {
              setCode(keepRecent);
              setErr(null);
            }}
          >
            <Icon name="clock" size={16} />
            <span>Last room</span>
            <strong>{keepRecent}</strong>
            <span className="rejoin__use">Use code</span>
          </button>
        )}
      </div>

      <div className="jam-grid">
        <article className="jam-card glass glass--thick glass-spot jam-card--host">
          <div className="jam-card__icon jam-card__icon--rose"><Icon name="crown" size={26} /></div>
          <h3 className="jam-card__title">Host a room</h3>
          <p className="jam-card__text">You get a room code and full control of play, pause, seek and the queue.</p>
          <button type="button" className="btn btn--accent jam-card__btn" onClick={onCreate} disabled={busy != null}>
            {busy === "create" ? (
              <>
                <Spinner size={17} />
                <span>{waking ? "Waking the jam server…" : "Opening room…"}</span>
              </>
            ) : (
              <>
                <Icon name="crown" size={17} />
                <span>Create room</span>
              </>
            )}
          </button>
        </article>

        <article className="jam-card glass glass--thick glass-spot jam-card--join">
          <div className="jam-card__icon jam-card__icon--violet"><Icon name="jam" size={26} /></div>
          <h3 className="jam-card__title">Join with a code</h3>
          <p className="jam-card__text">Got a code from a friend? Type it in and you'll sync up in a moment.</p>
          <div className="jam-code-row">
            <input
              className="field-input jam-code-input"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8));
                setErr(null);
              }}
              placeholder="ROOM CODE"
              aria-label="Room code"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={8}
            />
            <button type="button" className="btn btn--glass" onClick={onJoin} disabled={busy != null || code.trim().length < 4}>
              {busy === "join" ? <Spinner size={17} /> : <Icon name="chevronRight" size={18} />}
              <span>{busy === "join" ? (waking ? "Waking server…" : "Joining…") : "Join"}</span>
            </button>
          </div>
        </article>
      </div>

      {err && (
        <div className="form-error glass glass--thin" role="alert">
          <Icon name="x" size={16} />
          <span>{err}</span>
        </div>
      )}
      {busy && waking && (
        <div className="form-hint glass glass--thin">
          <span className="pulse-dot" />
          <span>The free jam server was asleep. Waking it up can take up to a minute — hang tight.</span>
        </div>
      )}

      <section>
        <SectionHeader title="How jam works" subtitle="Three steps, zero setup" />
        <div className="jam-steps">
          {[
            { n: "1", title: "Host opens a room", text: "The host gets a short room code. Playback runs from their device." },
            { n: "2", title: "Friends join with the code", text: "Everyone streams the same track and stays locked to the host's clock." },
            { n: "3", title: "Anyone queues songs", text: "Add tracks from search or your liked list. The host jumps, reorders or removes." },
          ].map((s) => (
            <div key={s.n} className="jam-step glass glass--thin glass-spot">
              <span className="jam-step__n">{s.n}</span>
              <div>
                <h4 className="jam-step__title">{s.title}</h4>
                <p className="jam-step__text">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Room
// ---------------------------------------------------------------------------
function useTicker(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function memberInitial(m: Member): string {
  return (m.name || "?").trim().slice(0, 1).toUpperCase() || "?";
}

function JamRoom({ roomId }: { roomId: string }) {
  const navigate = useNavigate();
  const room = useJamStore((s) => s.room);
  const me = useJamStore((s) => s.me);
  const error = useJamStore((s) => s.error);
  const joining = useJamStore((s) => s.joining);
  const hostSecret = useJamStore((s) => s.hostSecret);
  const connection = useJamStore((s) => s.connection);
  const clockOffsetMs = useJamStore((s) => s.clockOffsetMs);
  const profile = useMusicStore((s) => s.profile);
  const liked = useMusicStore((s) => s.liked);

  const [tried, setTried] = useState(0);
  const attemptRef = useRef("");
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Auto-join when the URL names a room we're not in yet.
  useEffect(() => {
    if (room && room.id === roomId) return;
    const key = roomId + ":" + tried;
    if (attemptRef.current === key) return;
    attemptRef.current = key;
    let cancelled = false;
    (async () => {
      const awake = await wakeServer(() => {});
      if (cancelled) return;
      if (!awake) {
        useJamStore.setState({ error: "Jam server didn't wake up. Check your connection and retry." });
        return;
      }
      await useJamStore.getState().joinRoom(roomId, useMusicStore.getState().profile.name || "Guest");
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId, room, tried]);

  // Escape hatch if the room id doesn't exist
  const notInRoom = !room || room.id !== roomId;

  if (notInRoom) {
    const failed = !joining && !!error;
    return (
      <div className="page">
        <PageHeader eyebrow="Jam" title={"Joining room " + roomId} subtitle="Syncing with the host…" />
        <div className="jam-wait glass glass--thick glass-spot">
          {failed ? (
            <>
              <div className="jam-wait__icon jam-wait__icon--bad"><Icon name="x" size={26} /></div>
              <h3 className="jam-wait__title">Couldn't join that room</h3>
              <p className="jam-wait__text">{error}</p>
              <div className="jam-wait__actions">
                <button type="button" className="btn btn--accent" onClick={() => { useJamStore.getState().clearError(); setTried((n) => n + 1); }}>
                  <Icon name="sync" size={17} />
                  <span>Try again</span>
                </button>
                <button type="button" className="btn btn--glass" onClick={() => navigate("/jam")}>
                  <span>Back to lobby</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <Spinner size={30} />
              <h3 className="jam-wait__title">Knocking on the door…</h3>
              <p className="jam-wait__text">Asking the jam server for room {roomId}. If the server was asleep this can take a minute.</p>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate("/jam")}>
                <span>Cancel</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return <JamRoomInner roomId={roomId} confirmLeave={confirmLeave} setConfirmLeave={setConfirmLeave} clockOffsetMs={clockOffsetMs} hostSecret={hostSecret} me={me} profileName={profile.name} liked={liked} connection={connection} navigate={navigate} />;
}

function JamRoomInner({
  roomId,
  confirmLeave,
  setConfirmLeave,
  clockOffsetMs,
  hostSecret,
  me,
  profileName,
  liked,
  connection,
  navigate,
}: {
  roomId: string;
  confirmLeave: boolean;
  setConfirmLeave: (v: boolean) => void;
  clockOffsetMs: number;
  hostSecret: string | null;
  me: Member | null;
  profileName: string;
  liked: Record<string, LikedEntry>;
  connection: string;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const room = useJamStore((s) => s.room);
  const hostOffline = useJamStore((s) => s.hostOffline);
  const joining = useJamStore((s) => s.joining);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Track[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  const [busyIds, setBusyIds] = useState<Record<string, true>>({});
  const [dragSeek, setDragSeek] = useState<number | null>(null);
  const now = useTicker(true);

  if (!room) return null;

  const myId = me?.id ?? "";
  const isHost = !!me && ((room.hostId != null && room.hostId === myId) || (room.hostId == null && (me.role === "host" || !!hostSecret)));
  const hostPresent = room.hostId != null;
  const current = room.queue.find((t) => t.id === room.currentTrackId) ?? room.queue[0] ?? null;
  const liveMs = roomPositionMs(room, clockOffsetMs, now);
  const curDurMs = Math.max(1, current ? (current.durationSec || 0) * 1000 : (room.queue[0]?.durationSec ?? 0) * 1000);
  const shownMs = dragSeek ?? Math.min(liveMs, curDurMs);
  const pct = Math.max(0, Math.min(100, (shownMs / curDurMs) * 100));

  const markBusy = (id: string, on: boolean) => {
    setBusyIds((prev) => {
      const next = { ...prev };
      if (on) next[id] = true;
      else delete next[id];
      return next;
    });
  };

  const copyCode = async () => {
    const ok = await copyText(room.id);
    useMusicStore.getState().pushToast(ok ? "Room code copied" : "Couldn't copy code", ok ? "success" : "error");
  };

  const leave = () => {
    useJamStore.getState().leaveRoom();
    navigate("/jam");
  };

  const runSearch = async () => {
    const query = q.trim();
    if (!query) return;
    const seq = ++searchSeq.current;
    setSearching(true);
    setResults(null);
    try {
      const found = await searchSongs(query, 10);
      if (seq === searchSeq.current) setResults(found);
    } catch {
      if (seq === searchSeq.current) setResults([]);
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  };

  const addTrack = async (t: Track) => {
    const key = trackKey(t);
    if (busyIds[key]) return;
    markBusy(key, true);
    await useJamStore.getState().addTrack(t);
    markBusy(key, false);
  };

  const addLiked = async () => {
    const tracks = likedList(liked).slice(0, 10).map((l) => l.track);
    if (!tracks.length) {
      useMusicStore.getState().pushToast("Like some songs first", "info");
      return;
    }
    await useJamStore.getState().addTracks(tracks);
  };

  const toggle = () => {
    if (!isHost) return;
    if (room.isPlaying) void useJamStore.getState().hostPause();
    else void useJamStore.getState().hostPlay();
  };

  const onSeekRelease = () => {
    if (!isHost || dragSeek == null) return;
    const val = dragSeek;
    setDragSeek(null);
    void useJamStore.getState().hostSeekMs(val);
  };

  const queue = room.queue;
  const pendingHost = !hostPresent && !isHost;

  return (
    <div className="page jam-room">
      <div className="jam-head glass glass--thick glass-spot">
        <div className="jam-head__top">
          <div className="jam-head__title-wrap">
            <div className="eyebrow">
              <span className={"conn-dot conn-dot--" + (connection === "connected" ? "ok" : "wait")} />
              {connection === "connected" ? "Live jam room" : "Reconnecting…"}
            </div>
            <h1 className="jam-head__title">
              Room <button type="button" className="jam-head__code" onClick={copyCode} title="Copy room code">{room.id}<Icon name="copy" size={15} /></button>
            </h1>
          </div>
          <div className="jam-head__actions">
            <button type="button" className="btn btn--glass btn--sm" onClick={() => void useJamStore.getState().shareInvite()}>
              <Icon name="share" size={16} />
              <span>Share invite</span>
            </button>
            {!confirmLeave ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmLeave(true)}>
                <Icon name="logout" size={16} />
                <span>Leave</span>
              </button>
            ) : (
              <span className="confirm-inline">
                <span>Leave room?</span>
                <button type="button" className="btn btn--danger btn--sm" onClick={leave}>Leave</button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmLeave(false)}>Stay</button>
              </span>
            )}
          </div>
        </div>

        <div className="jam-head__row">
          <div className="member-strip" aria-label="People in this room">
            {room.members.map((m) => {
              const isRoomHost = m.id === room.hostId || m.role === "host";
              return (
                <span key={m.id} className={"member glass glass--clear" + (m.id === room.hostId ? " is-host" : "") + (m.id === myId ? " is-me" : "")}>
                  <span className="member__av">{memberInitial(m)}</span>
                  <span className="member__name">{m.name}{m.id === myId ? " (you)" : ""}</span>
                  {isRoomHost && <Icon name="crown" size={13} />}
                </span>
              );
            })}
          </div>
          <span className={"role-pill " + (isHost ? "role-pill--host" : "role-pill--listener")}>
            <Icon name={isHost ? "crown" : "live"} size={14} />
            {isHost ? "You're hosting" : "You're listening"}
          </span>
        </div>
      </div>

      {pendingHost && (
        <div className="notice notice--warn glass glass--thin" role="status">
          <Icon name="clock" size={18} />
          <span>
            {hostOffline ? "The host's connection dropped." : "The host is offline."} Playback is paused until they come back — the room stays open for a few minutes.
          </span>
        </div>
      )}
      {isHost && hostSecret && !hostPresent && (
        <div className="notice glass glass--thin" role="status">
          <Icon name="crown" size={18} />
          <span>You're the host of this room. Reconnect if playback stops responding.</span>
        </div>
      )}

      <section className="jam-now glass glass--thick glass-spot" aria-label="Now playing in jam">
        <div className="jam-now__art-wrap">
          {current ? <Artwork className={"jam-now__art" + (room.isPlaying ? " is-playing" : "")} src={current.thumbnail} alt="" eager /> : <div className="jam-now__empty"><Icon name="music" size={34} /></div>}
        </div>
        <div className="jam-now__body">
          <div className="eyebrow">{current ? (room.isPlaying ? "Now playing" : "Paused") : "Queue is empty"}</div>
          <h2 className="jam-now__title">{current ? current.title : "Add a first song to start the jam"}</h2>
          <p className="jam-now__sub">{current ? current.artist : "Anyone can add tracks below, or the host can drop a favourite in."}</p>

          {current && (
            <>
              <div className="jam-seek">
                <span>{formatTime(shownMs)}</span>
                <input
                  type="range"
                  className="seek__input"
                  min={0}
                  max={Math.round(curDurMs)}
                  step={250}
                  value={Math.round(shownMs)}
                  disabled={!isHost || !hostPresent}
                  onChange={(e) => setDragSeek(Number(e.target.value))}
                  onPointerUp={onSeekRelease}
                  onTouchEnd={onSeekRelease}
                  onKeyUp={onSeekRelease}
                  onBlur={onSeekRelease}
                  aria-label="Seek in jam"
                  style={{ "--pct": pct + "%" } as CSSProperties}
                />
                <span>{formatTime(curDurMs)}</span>
              </div>
              <div className="jam-now__transport">
                {isHost ? (
                  <>
                    <button type="button" className="ctrl ctrl--main glass glass--accent glass-spot" onClick={toggle} aria-label={room.isPlaying ? "Pause for everyone" : "Play for everyone"}>
                      <Icon name={room.isPlaying ? "pause" : "play"} size={28} />
                    </button>
                    <button type="button" className="ctrl" onClick={() => void useJamStore.getState().hostNext()} aria-label="Next track for everyone">
                      <Icon name="next" size={24} />
                    </button>
                    <button type="button" className="btn btn--glass btn--sm" onClick={() => void useJamStore.getState().hostResync()}>
                      <Icon name="sync" size={16} />
                      <span>Re-sync everyone</span>
                    </button>
                  </>
                ) : (
                  <div className="jam-live glass glass--thin">
                    <span className={"live-dot" + (room.isPlaying ? "" : " is-idle")} />
                    <span>{room.isPlaying ? "Synced with host" : "Host paused playback"}{hostPresent ? "" : " · host offline"}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      <div className="jam-cols">
        <section className="jam-add glass glass--thick glass-spot" aria-label="Add songs to the jam">
          <SectionHeader title="Add songs" subtitle="Search and drop tracks into the shared queue" />
          <form className="jam-search" onSubmit={(e) => { e.preventDefault(); void runSearch(); }}>
            <span className="search-bar__icon"><Icon name="search" size={18} /></span>
            <input
              className="field-input jam-search__input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Song, artist, album…"
              aria-label="Search songs to add"
              autoComplete="off"
              enterKeyHint="search"
            />
            <button type="submit" className="btn btn--accent btn--sm" disabled={searching || !q.trim()}>
              {searching ? <Spinner size={15} /> : <Icon name="search" size={15} />}
              <span>Find</span>
            </button>
          </form>
          <div className="jam-add__quick">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void addLiked()}>
              <Icon name="heart" size={15} />
              <span>Queue my liked songs</span>
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => { setQ(""); setResults(null); }}
            >
              <Icon name="x" size={15} />
              <span>Reset</span>
            </button>
          </div>

          {searching && (
            <div className="saving-strip"><Spinner size={16} /><span>Searching…</span></div>
          )}
          {results && results.length === 0 && !searching && (
            <p className="jam-add__empty">No matches. Try a shorter search.</p>
          )}
          {results && results.length > 0 && (
            <div className="jam-results">
              {results.slice(0, 8).map((t, i) => {
                const key = trackKey(t);
                const busy = !!busyIds[key];
                const inQueue = room.queue.some((x) => x.id === t.id);
                return (
                  <div key={key + i} className="jam-result">
                    <Artwork className="jam-result__art" src={t.thumbnail} alt="" />
                    <div className="jam-result__meta">
                      <span className="jam-result__title">{t.title}</span>
                      <span className="jam-result__sub">{t.artist}{t.durationSec ? " · " + formatTime(t.durationSec * 1000) : ""}</span>
                    </div>
                    <button
                      type="button"
                      className={"jam-result__add " + (inQueue ? "is-in" : "")}
                      onClick={() => void addTrack(t)}
                      disabled={busy}
                      aria-label={"Add " + t.title + " to jam queue"}
                    >
                      {busy ? <Spinner size={15} /> : <Icon name={inQueue ? "check" : "plus"} size={17} />}
                      <span>{inQueue ? "Queued" : "Queue"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="jam-queue glass glass--thick glass-spot" aria-label="Jam queue">
          <SectionHeader
            title="Up next"
            subtitle={queue.length ? queue.length + (queue.length === 1 ? " track" : " tracks") + " in the room queue" : "Nothing queued yet"}
          />
          {queue.length === 0 ? (
            <p className="jam-add__empty">Search for a song on the left and tap Queue — or let the host pick the first track.</p>
          ) : (
            <div className="jam-qlist">
              {queue.map((t, i) => {
                const isCur = i === 0 || t.id === room.currentTrackId;
                const key = trackKey(t) + ":" + i;
                return (
                  <div key={key} className={"jam-qrow" + (isCur ? " is-current" : "")}>
                    <button
                      type="button"
                      className="jam-qrow__main"
                      onClick={() => { if (isHost && !isCur) void useJamStore.getState().hostJump(t.id); }}
                      disabled={!isHost || isCur}
                      aria-label={isCur ? "Now playing: " + t.title : "Jump everyone to " + t.title}
                    >
                      <span className="jam-qrow__idx">{isCur ? <Icon name="volume" size={15} /> : i + 1}</span>
                      <Artwork className="jam-qrow__art" src={t.thumbnail} alt="" />
                      <span className="jam-qrow__meta">
                        <span className="jam-qrow__title">{t.title}</span>
                        <span className="jam-qrow__sub">{t.artist}</span>
                      </span>
                      {isCur && <span className="jam-qrow__now">Now</span>}
                    </button>
                    {isHost && (
                      <div className="jam-qrow__actions">
                        <button type="button" className="row-btn" disabled={i <= 1} onClick={() => void useJamStore.getState().hostMove(t.id, "up")} aria-label={"Move " + t.title + " up"}>
                          <Icon name="arrowUp" size={16} />
                        </button>
                        <button type="button" className="row-btn" disabled={i === 0 || i >= queue.length - 1} onClick={() => void useJamStore.getState().hostMove(t.id, "down")} aria-label={"Move " + t.title + " down"}>
                          <Icon name="arrowDown" size={16} />
                        </button>
                        <button type="button" className="row-btn row-btn--danger" disabled={i === 0} onClick={() => void useJamStore.getState().hostRemove(t.id)} aria-label={"Remove " + t.title + " from queue"}>
                          <Icon name="x" size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

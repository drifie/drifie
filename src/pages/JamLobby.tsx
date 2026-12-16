import React from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { SearchIcon, GroupIcon, ArrowRightIcon } from "../components/icons";
import { apiOrigin } from "../lib/config";

export default function JamLobby() {
  const nav = useNavigate();
  const createRoom = useJamStore((s) => s.createRoom);
  const joinRoom = useJamStore((s) => s.joinRoom);
  const myName = useJamStore((s) => s.myName);

  const [name, setName] = React.useState(myName);
  const [joinCode, setJoinCode] = React.useState("");
  const [busyAction, setBusyAction] = React.useState<"create" | "join" | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  // Fast pre-flight: if the PC backend is unreachable (server off /
  // different WiFi), fail in ~3s with a clear message instead of
  // looking like the tap did nothing for 12 seconds.
  async function serverReachable(): Promise<boolean> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    try {
      const r = await fetch(`${apiOrigin()}/api/health`, { signal: ctrl.signal });
      return r.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
  }

  const unreachableMsg =
    "PC server tak nahi pahuncha — PC par server chalu rakho aur phone ko usi WiFi par rakho, phir dobara try karo.";

  async function onCreate() {
    setBusyAction("create");
    setErr(null);
    try {
      if (!(await serverReachable())) throw new Error(unreachableMsg);
      await createRoom(name || "Host");
      const id = useJamStore.getState().room?.id;
      if (id) nav(`/jam/${id}`);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyAction(null);
    }
  }

  async function onJoin() {
    setBusyAction("join");
    setErr(null);
    try {
      if (!(await serverReachable())) throw new Error(unreachableMsg);
      await joinRoom(joinCode, name || "Guest");
      const id = useJamStore.getState().room?.id;
      if (id) nav(`/jam/${id}`);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="pt-6 max-w-2xl">
      <h2 className="text-[32px] font-bold tracking-tight text-ink-primary mb-2">Jam together</h2>
      <p className="text-ink-secondary mb-8">
        One host plays, everyone listens in sync. Anyone in the room can add songs to the shared queue.
      </p>

      <div className="glass rounded-[24px] p-6 mb-4">
        <label className="text-xs uppercase font-bold text-ink-secondary tracking-wider">Your name</label>
        <input
          className="w-full bg-white/60 dark:bg-white/10 backdrop-blur rounded-[12px] ring-1 ring-black/10 dark:ring-white/15 focus:ring-brand outline-none px-4 py-3 text-xl font-bold text-ink-primary mt-2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Avery"
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <button
          className="glass rounded-[24px] p-6 text-left transition group active:scale-[0.99] disabled:opacity-60"
          onClick={onCreate}
          disabled={busyAction != null}
        >
          <GroupIcon className="text-3xl text-brand mb-3" />
          <div className="text-xl font-bold mb-1">Create a room</div>
          <p className="text-sm text-ink-secondary mb-4">You'll be the host — your player drives everyone.</p>
          <div className="text-brand text-sm font-bold flex items-center gap-2 group-hover:gap-2 transition-all">
            {busyAction === "create" ? (
              <>
                <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                Creating room…
              </>
            ) : (
              <>
                Start jamming <ArrowRightIcon className="text-sm" />
              </>
            )}
          </div>
        </button>

        <div className="glass rounded-[24px] p-6 text-left">
          <SearchIcon className="text-3xl text-brand mb-3" />
          <div className="text-xl font-bold mb-1">Join with code</div>
          <p className="text-sm text-ink-secondary mb-4">Got a room code? Punch it in.</p>
          <input
            className="w-full bg-white/60 dark:bg-white/10 backdrop-blur border border-black/10 dark:border-white/15 focus:border-brand rounded-[12px] px-4 py-3 text-center text-2xl tracking-[0.4em] uppercase font-bold text-ink-primary outline-none"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())}
            placeholder="ROOM CODE"
            maxLength={6}
          />
          <button
            className="btn-pill-white mt-3 w-full h-10 text-sm disabled:opacity-60"
            onClick={onJoin}
            disabled={busyAction != null || joinCode.length < 4}
          >
            {busyAction === "join" ? (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                Joining…
              </span>
            ) : (
              "Join"
            )}
          </button>
        </div>
      </div>

      {err && <p className="mt-4 text-brand text-sm">{err}</p>}
    </div>
  );
}
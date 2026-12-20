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

  // Pre-flight: make sure the Jam server is awake. Render's free tier
  // sleeps after ~15 min idle and needs ~50 s to wake; the old 3 s check
  // failed every time it was asleep ("PC server tak nahi pahuncha"),
  // which looked like Jam only worked while the PC was on.
  const [waking, setWaking] = React.useState(false);
  async function serverReachable(): Promise<boolean> {
    const deadline = Date.now() + 75000;
    const showWake = setTimeout(() => setWaking(true), 2500);
    try {
      while (Date.now() < deadline) {
        if (await pingOnce(Math.min(25000, deadline - Date.now()))) return true;
        await new Promise((r) => setTimeout(r, 1500));
      }
      return false;
    } finally {
      clearTimeout(showWake);
      setWaking(false);
    }
  }
  async function pingOnce(ms: number): Promise<boolean> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(`${apiOrigin()}/api/health`, { signal: ctrl.signal });
      return r.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
  }

  const unreachableMsg = "Jam server did not wake up. Check your internet and try again.";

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
    <div className="max-w-2xl">
      <h2 className="large-title">Jam together</h2>
      <p className="text-[14px] leading-[19px] text-ink-secondary -mt-2 mb-6">
        One host plays, everyone listens in sync. Anyone in the room can add songs to the shared queue.
      </p>

      <div className="bg-surface rounded-[22px] p-4 mb-3">
        <label className="block text-[13px] leading-[18px] font-medium text-ink-secondary">Your name</label>
        <input
          className="field-fill mt-2 !h-12 !text-[17px] !font-medium"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Avery"
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <button
          className="bg-surface rounded-[22px] p-5 text-left press-opacity disabled:opacity-50"
          onClick={onCreate}
          disabled={busyAction != null}
        >
          <GroupIcon className="text-[28px] text-accent mb-3" />
          <div className="text-[20px] leading-[25px] font-bold tracking-[-0.3px] text-ink-primary mb-1">Create a room</div>
          <p className="text-[14px] leading-[19px] text-ink-secondary mb-4">You'll be the host — your player drives everyone.</p>
          <div className="text-accent-text text-[15px] leading-[20px] font-semibold flex items-center gap-1.5">
            {busyAction === "create" ? (
              <>
                <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                {waking ? "Waking up the Jam server… (up to a minute)" : "Creating room…"}
              </>
            ) : (
              <>
                Start jamming <ArrowRightIcon className="text-sm" />
              </>
            )}
          </div>
        </button>

        <div className="bg-surface rounded-[22px] p-5 text-left">
          <SearchIcon className="text-[28px] text-accent mb-3" />
          <div className="text-[20px] leading-[25px] font-bold tracking-[-0.3px] text-ink-primary mb-1">Join with code</div>
          <p className="text-[14px] leading-[19px] text-ink-secondary mb-4">Got a room code? Punch it in.</p>
          <input
            className="field-fill !h-12 text-center !text-[22px] tracking-[0.4em] uppercase !font-semibold"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())}
            placeholder="ROOM CODE"
            maxLength={6}
          />
          <button
            className="btn-pill btn-pill-brand mt-3 w-full h-11"
            onClick={onJoin}
            disabled={busyAction != null || joinCode.length < 4}
          >
            {busyAction === "join" ? (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                {waking ? "Waking up server…" : "Joining…"}
              </span>
            ) : (
              "Join"
            )}
          </button>
        </div>
      </div>

      {err && (
        <p className="mt-4 text-[13px] leading-[18px] font-medium" style={{ color: "rgb(var(--red-text))" }}>
          {err}
        </p>
      )}
    </div>
  );
}

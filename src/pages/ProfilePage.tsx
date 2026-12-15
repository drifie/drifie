import React from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { SongRow } from "./SearchPage";
import { ChevronLeftIcon, HeartIcon } from "../components/icons";
import { fileToAvatar, loadAvatar, saveAvatar } from "../lib/avatar";
import {
  loadGoogleProfile,
  signInWithGoogle,
  signOutGoogle,
  type GoogleProfile,
} from "../lib/googleAuth";

export default function ProfilePage() {
  const nav = useNavigate();
  const myName = useJamStore((s) => s.myName);
  const myId = useJamStore((s) => s.myId);
  const room = useJamStore((s) => s.room);
  const liked = useJamStore((s) => s.liked);
  const history = useJamStore((s) => s.history);
  const personalQueue = useJamStore((s) => s.personalQueue);
  const personalAdd = useJamStore((s) => s.personalAdd);
  const renameMe = useJamStore((s) => s.renameMe);

  const [draftName, setDraftName] = React.useState(myName);
  const [avatar, setAvatar] = React.useState<string | null>(() => loadAvatar());
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    const sync = () => setAvatar(loadAvatar());
    window.addEventListener("drifie:avatar", sync);
    return () => window.removeEventListener("drifie:avatar", sync);
  }, []);
  const [googleProfile, setGoogleProfile] = React.useState<GoogleProfile | null>(() =>
    loadGoogleProfile(),
  );
  const [googleBusy, setGoogleBusy] = React.useState(false);
  const [googleError, setGoogleError] = React.useState<string | null>(null);
  React.useEffect(() => {
    const sync = () => setGoogleProfile(loadGoogleProfile());
    window.addEventListener("drifie:google", sync);
    return () => window.removeEventListener("drifie:google", sync);
  }, []);
  React.useEffect(() => {
    setDraftName(myName);
  }, [myName]);

  const totalPlays = React.useMemo(
    () => history.reduce((a, h) => a + h.plays, 0),
    [history],
  );
  const topSongs = React.useMemo(
    () => [...history].sort((a, b) => b.plays - a.plays).slice(0, 5),
    [history],
  );
  const recent = React.useMemo(
    () => [...history].sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 8),
    [history],
  );

  const initial = (myName.trim().charAt(0) || "G").toUpperCase();
  const displayName = myName.trim() || "Guest";

  const saveName = async () => {
    const next = draftName.trim();
    if (next && next !== myName) await renameMe(next);
  };

  return (
    <div className="pt-2">
      <button
        className="glass-chip w-9 h-9 rounded-full flex items-center justify-center text-ink-primary active:scale-95 transition mb-4"
        onClick={() => nav(-1)}
        aria-label="Go back"
      >
        <ChevronLeftIcon className="text-base" />
      </button>

      <div className="flex flex-col items-center text-center anim-rise-in">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label="Change profile photo"
          title="Change profile photo"
          className="relative w-24 h-24 rounded-full bg-gradient-to-br from-[#ff8fa3] via-[#fa2d48] to-[#c9183a] flex items-center justify-center text-white text-4xl font-black shadow-popover ring-1 ring-white/25 overflow-hidden cursor-pointer active:scale-95 transition"
          style={{
            boxShadow:
              "0 18px 36px -8px rgba(250,45,72,0.55), inset 0 2px 0 rgba(255,255,255,0.45), inset 0 -10px 18px rgba(0,0,0,0.20)",
          }}
        >
          {avatar ? (
            <img src={avatar} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
              <span className="relative" style={{ filter: "drop-shadow(0 3px 5px rgba(0,0,0,0.35))" }}>
                {initial}
              </span>
            </>
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              saveAvatar(await fileToAvatar(file));
            } catch {
              /* unreadable image — keep current photo */
            }
          }}
          aria-label="Upload profile photo"
        />
        <h1 className="text-[26px] font-bold tracking-tight text-ink-primary mt-4">{displayName}</h1>
        <p className="text-sm text-ink-secondary mt-1">
          {room ? `In Jam Room ${room.id}` : myId ? `Listener • ID ${myId.slice(0, 8)}` : "Guest listener"}
        </p>
        <div className="flex items-center gap-2 mt-3">
          <button
            onClick={() => fileRef.current?.click()}
            className="glass-chip h-9 px-4 rounded-full text-[13px] font-semibold text-ink-primary active:scale-95 transition"
          >
            {avatar ? "Change photo" : "Add photo"}
          </button>
          {avatar && (
            <button
              onClick={() => saveAvatar(null)}
              className="h-9 px-3 rounded-full text-[13px] font-semibold text-brand active:scale-95 transition"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <div className="max-w-md mx-auto w-full mt-6 flex items-center gap-2">
        <input
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void saveName();
          }}
          placeholder="Your name"
          maxLength={32}
          className="search-pill flex-1 h-11"
          aria-label="Your name"
        />
        <button
          onClick={() => void saveName()}
          disabled={!draftName.trim() || draftName.trim() === myName}
          className="btn-pill-brand px-5 h-11 text-sm disabled:opacity-50 shrink-0"
        >
          Save
        </button>
      </div>

      <div className="max-w-md mx-auto w-full mt-4 glass rounded-[20px] p-4 flex items-center gap-3">
        <span className="relative w-9 h-9 shrink-0">
          <span
            className="absolute inset-0 rounded-full ring-1 ring-black/10"
            style={{
              background:
                "conic-gradient(#ea4335 0 25%, #fbbc05 0 50%, #34a853 0 75%, #4285f4 0)",
            }}
          />
          <span className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
        </span>
        <div className="flex-1 min-w-0">
          {googleProfile ? (
            <>
              <div className="font-semibold truncate text-ink-primary">
                {googleProfile.email || googleProfile.name}
              </div>
              <div className="text-xs text-ink-secondary">Connected with Google</div>
            </>
          ) : (
            <>
              <div className="font-semibold text-ink-primary">Google account</div>
              <div className="text-xs text-ink-secondary">
                Sign in with Gmail — name aur photo auto aa jayega
              </div>
            </>
          )}
        </div>
        {googleProfile ? (
          <button
            className="h-9 px-4 rounded-full text-[13px] font-semibold text-brand ring-1 ring-brand/40 active:scale-95 transition shrink-0"
            onClick={async () => {
              await signOutGoogle();
              setGoogleProfile(null);
            }}
          >
            Sign out
          </button>
        ) : (
          <button
            className="h-9 px-4 rounded-full bg-white text-black text-[13px] font-semibold shadow-card active:scale-95 transition disabled:opacity-60 shrink-0"
            disabled={googleBusy}
            onClick={async () => {
              setGoogleBusy(true);
              setGoogleError(null);
              try {
                const p = await signInWithGoogle();
                setGoogleProfile(p);
                if (p.name) await renameMe(p.name);
              } catch (e: any) {
                setGoogleError(
                  String(e?.message ?? e ?? "Google sign-in fail ho gaya. Dobara try karo."),
                );
              } finally {
                setGoogleBusy(false);
              }
            }}
          >
            {googleBusy ? "Signing in…" : "Sign in"}
          </button>
        )}
      </div>
      {googleError && (
        <p className="text-center text-xs text-brand mt-2 max-w-md mx-auto px-4">{googleError}</p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 max-w-2xl mx-auto w-full">
        {[
          { label: "Liked songs", value: liked.length },
          { label: "Played songs", value: history.length },
          { label: "Total plays", value: totalPlays },
          { label: "In queue", value: personalQueue.length },
        ].map((s) => (
          <div
            key={s.label}
            className="glass rounded-[18px] p-4 text-center anim-rise-in"
          >
            <div className="text-[22px] font-black text-ink-primary tabular-nums">{s.value}</div>
            <div className="text-xs text-ink-secondary mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {topSongs.length > 0 && (
        <section className="mt-8 max-w-2xl mx-auto w-full">
          <h3 className="text-[20px] font-bold tracking-tight text-ink-primary mb-3">Your top songs</h3>
          <div>
            {topSongs.map((h, i) => (
              <SongRow
                key={`${h.track.id}-${i}`}
                t={h.track}
                index={i}
                onPlay={(track) => personalAdd(track, true)}
                onAdd={(track) => personalAdd(track, false)}
              />
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-8 max-w-2xl mx-auto w-full">
          <h3 className="text-[20px] font-bold tracking-tight text-ink-primary mb-3">Recently played</h3>
          <div>
            {recent.map((h, i) => (
              <SongRow
                key={`${h.track.id}-${i}`}
                t={h.track}
                index={i}
                onPlay={(track) => personalAdd(track, true)}
                onAdd={(track) => personalAdd(track, false)}
              />
            ))}
          </div>
        </section>
      )}

      <section className="mt-8 max-w-2xl mx-auto w-full">
        <h3 className="text-[20px] font-bold tracking-tight text-ink-primary mb-3 flex items-center gap-2">
          <HeartIcon className="text-brand text-lg" /> Liked songs
        </h3>
        {liked.length === 0 ? (
          <p className="text-sm text-ink-secondary py-4">
            No liked songs yet — tap the heart on any song to save it here.
          </p>
        ) : (
          <div>
            {liked.slice(0, 8).map((t, i) => (
              <SongRow
                key={`${t.id}-${i}`}
                t={t}
                index={i}
                onPlay={(track) => personalAdd(track, true)}
                onAdd={(track) => personalAdd(track, false)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

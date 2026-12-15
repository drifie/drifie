import React from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { SongRow } from "./SearchPage";
import { ChevronLeftIcon, HeartIcon, PlayIcon, TrashIcon } from "../components/icons";
import {
  downloadedTrack,
  loadDownloads,
  removeDownload,
  type DownloadedMeta,
} from "../lib/downloads";
import { fileToAvatar, loadAvatar, saveAvatar } from "../lib/avatar";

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

  const [downloads, setDownloads] = React.useState<DownloadedMeta[]>(() => loadDownloads());
  React.useEffect(() => {
    const sync = () => setDownloads(loadDownloads());
    window.addEventListener("drifie:downloads", sync);
    return () => window.removeEventListener("drifie:downloads", sync);
  }, []);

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

      {downloads.length > 0 && (
        <section className="mt-8 max-w-2xl mx-auto w-full">
          <h3 className="text-[20px] font-bold tracking-tight text-ink-primary mb-3">
            Downloaded
            <span className="text-sm font-medium text-ink-secondary ml-2">
              {downloads.length} songs offline
            </span>
          </h3>
          <div>
            {downloads.map((meta) => (
              <div
                key={meta.id}
                className="flex items-center gap-3 px-2 py-2.5 border-b border-black/[0.08] dark:border-white/10"
              >
                <span className="relative block w-12 h-12 rounded-[10px] overflow-hidden ring-1 ring-black/10 dark:ring-white/10 shrink-0 bg-black/5 dark:bg-white/10">
                  <img
                    src={meta.thumbnail}
                    alt=""
                    className="absolute inset-0 block h-full w-full object-cover"
                  />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="truncate text-[15px] font-medium text-ink-primary" title={meta.title}>
                    {meta.title}
                  </div>
                  <div className="truncate text-sm text-ink-secondary">
                    {meta.artist} • {(meta.size / 1048576).toFixed(1)} MB • offline
                  </div>
                </div>
                <button
                  className="btn-circle-md shrink-0"
                  aria-label={`Play ${meta.title} offline`}
                  onClick={() => personalAdd(downloadedTrack(meta), true)}
                >
                  <PlayIcon className="text-base ml-0.5" />
                </button>
                <button
                  className="btn-icon !p-2 !text-brand shrink-0"
                  aria-label={`Delete download of ${meta.title}`}
                  title="Delete download"
                  onClick={() => void removeDownload(meta.id)}
                >
                  <TrashIcon className="text-lg" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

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

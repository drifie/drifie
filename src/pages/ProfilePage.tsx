import React from "react";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import { SongRow } from "./SearchPage";
import { ChevronLeftIcon, PlayIcon, TrashIcon } from "../components/icons";
import {
  downloadedTrack,
  loadDownloads,
  removeDownload,
  type DownloadedMeta,
} from "../lib/downloads";
import { fileToAvatar, loadAvatar, saveAvatar } from "../lib/avatar";
import { loadGlassTint, saveGlassTint } from "../lib/glass";
import { THEMES, DEFAULT_THEME, applyColorTheme, loadColorTheme, themeSwatch } from "../lib/themes";
import { loadLockDisc, saveLockDisc } from "../lib/discArtwork";
import { LOCAL_TRACKS } from "../lib/localTracks";

export default function ProfilePage() {
  const nav = useNavigate();
  const myName = useJamStore((s) => s.myName);
  const myId = useJamStore((s) => s.myId);
  const room = useJamStore((s) => s.room);
  const liked = useJamStore((s) => s.liked);
  const history = useJamStore((s) => s.history);
  const personalQueue = useJamStore((s) => s.personalQueue);
  // Liquid Glass tint (Clear 0 .. Tinted 100), applied live app-wide.
  const [glassTint, setGlassTint] = React.useState(loadGlassTint);
  const [colorTheme, setColorTheme] = React.useState(loadColorTheme);
  const [lockDisc, setLockDisc] = React.useState(loadLockDisc);
  const pickTheme = (id: string) => {
    setColorTheme(id);
    applyColorTheme(id);
  };
  const personalIdx = useJamStore((s) => s.personalIdx);
  const glassPreviewArt =
    (personalIdx >= 0 ? personalQueue[personalIdx]?.thumbnail : "") || LOCAL_TRACKS[0]?.thumbnail || "";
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
    <div>
      <button
        className="btn-circle lg w-11 h-11 text-ink-primary mb-3"
        onClick={() => nav(-1)}
        aria-label="Go back"
      >
        <ChevronLeftIcon className="text-[19px]" />
      </button>

      <div className="flex flex-col items-center text-center anim-rise-in">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label="Change profile photo"
          title="Change profile photo"
          className="relative w-24 h-24 rounded-full bg-fill flex items-center justify-center text-ink-primary text-[36px] leading-none font-semibold overflow-hidden cursor-pointer press-opacity ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
        >
          {avatar ? (
            <img src={avatar} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <>
              <span className="relative">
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
        <h1 className="text-[26px] leading-[32px] font-bold tracking-[-0.3px] text-ink-primary mt-4">{displayName}</h1>
        <p className="text-[14px] leading-[19px] text-ink-secondary mt-1">
          {room ? `In Jam Room ${room.id}` : myId ? `Listener • ID ${myId.slice(0, 8)}` : "Guest listener"}
        </p>
        <div className="flex items-center gap-2 mt-3">
          <button
            onClick={() => fileRef.current?.click()}
            className="chip"
          >
            {avatar ? "Change photo" : "Add photo"}
          </button>
          {avatar && (
            <button
              onClick={() => saveAvatar(null)}
              className="chip chip-on"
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
          className="field-fill !h-11 flex-1 min-w-0"
          aria-label="Your name"
        />
        <button
          onClick={() => void saveName()}
          disabled={!draftName.trim() || draftName.trim() === myName}
          className="btn-pill btn-pill-brand h-11 px-5 shrink-0"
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
            className="bg-surface rounded-[16px] p-4 text-center anim-rise-in"
          >
            <div className="text-[22px] leading-[28px] font-bold tracking-[-0.3px] text-ink-primary tabular-nums">{s.value}</div>
            <div className="text-[12px] leading-[16px] text-ink-secondary mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      <section className="mt-7 max-w-2xl mx-auto w-full">
        <h3 className="title-22 mb-3">Liquid Glass</h3>
        <div className="bg-surface rounded-[22px] p-4">
          {/* Live preview: a glass capsule over artwork, like the tab bar. */}
          <div className="relative h-28 rounded-[14px] overflow-hidden mb-4 bg-fill">
            {glassPreviewArt && (
              <img src={glassPreviewArt} alt="" className="absolute inset-0 h-full w-full object-cover scale-110" />
            )}
            <div className="absolute inset-x-4 bottom-3 lg rounded-full h-12 flex items-center justify-around text-ink-primary text-[11px] font-semibold">
              <span className="text-accent-strong">Home</span>
              <span>Search</span>
              <span>Jam</span>
              <span>Library</span>
            </div>
          </div>
          <div className="flex items-center justify-between text-[13px] leading-[18px] font-medium text-ink-secondary mb-2">
            <span>Clear</span>
            <span className="tabular-nums text-ink-tertiary">{glassTint}%</span>
            <span>Tinted</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={glassTint}
            aria-label="Liquid Glass tint"
            className="spotify w-full"
            style={{ "--track": `linear-gradient(to right, #0066FF ${glassTint}%, rgba(120,120,128,0.3) ${glassTint}%)` } as React.CSSProperties}
            onChange={(e) => {
              const v = Number(e.target.value);
              setGlassTint(v);
              saveGlassTint(v);
            }}
          />
          <p className="text-[13px] leading-[18px] text-ink-secondary mt-2">
            Clear lets the music artwork show through the bars. Tinted makes them more frosted and easier to read.
          </p>
        </div>
      </section>

      <section className="mt-7 max-w-2xl mx-auto w-full">
        <h3 className="title-22 mb-3">Themes</h3>
        <div className="bg-surface rounded-[22px] p-4">
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-x-2 gap-y-4">
            {[{ id: DEFAULT_THEME, name: "Drifie", swatch: "linear-gradient(135deg, #F6F5F1 0%, #F6F5F1 48%, #0E0F12 52%, #0066FF 100%)" },
              ...THEMES.map((t) => ({ id: t.id, name: t.name, swatch: themeSwatch(t) }))].map((t) => {
              const selected = colorTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickTheme(t.id)}
                  aria-pressed={selected}
                  aria-label={`${t.name} theme`}
                  className="flex flex-col items-center gap-1.5 transition-transform active:scale-95"
                >
                  <span
                    className={`relative h-12 w-12 rounded-full ring-offset-2 ring-offset-surface transition-shadow ${
                      selected ? "ring-2 ring-accent" : "ring-1 ring-hairline"
                    }`}
                    style={{ background: t.swatch }}
                  >
                    {selected && (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.5))" }}>
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                    )}
                  </span>
                  <span className={`text-[11px] leading-[14px] text-center ${selected ? "text-ink-primary font-semibold" : "text-ink-secondary"}`}>
                    {t.name}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[13px] leading-[18px] text-ink-secondary mt-4">
            Changes the background, accent, glass tint and lyrics colour everywhere. Drifie is the original look.
          </p>
        </div>
      </section>

      <section className="mt-7 max-w-2xl mx-auto w-full">
        <h3 className="title-22 mb-3">Lock Screen</h3>
        <div className="bg-surface rounded-[22px] px-4">
          <label className="flex items-center justify-between gap-4 min-h-[56px] py-2">
            <span className="min-w-0">
              <span className="block text-[16px] leading-[21px] text-ink-primary">Lockscreen Disc Artwork</span>
              <span className="block text-[13px] leading-[18px] text-ink-secondary">
                Shows the song as a vinyl disc on the lock screen, Control Centre and Dynamic Island.
              </span>
            </span>
            <input
              type="checkbox"
              className="ios-switch"
              checked={lockDisc}
              onChange={(e) => {
                setLockDisc(e.target.checked);
                saveLockDisc(e.target.checked);
              }}
              aria-label="Lockscreen Disc Artwork"
            />
          </label>
        </div>
      </section>

      {downloads.length > 0 && (
        <section className="mt-7 max-w-2xl mx-auto w-full">
          <div className="flex items-baseline gap-2 mb-2">
            <h3 className="title-22">Downloaded</h3>
            <span className="text-[13px] text-ink-tertiary">
              {downloads.length} songs offline
            </span>
          </div>
          <div>
            {downloads.map((meta) => (
              <div
                key={meta.id}
                className="relative flex items-center gap-3 min-h-[64px] py-[13px]"
              >
                <span className="thumb-36">
                  <img
                    src={meta.thumbnail}
                    alt=""
                    className="absolute inset-0 block h-full w-full object-cover"
                  />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="row-title truncate" title={meta.title}>
                    {meta.title}
                  </div>
                  <div className="row-sub truncate">
                    {meta.artist} • {(meta.size / 1048576).toFixed(1)} MB • offline
                  </div>
                </div>
                <button
                  className="btn-circle btn-circle-md w-9 h-9 shrink-0"
                  aria-label={`Play ${meta.title} offline`}
                  onClick={() => personalAdd(downloadedTrack(meta), true)}
                >
                  <PlayIcon className="text-base ml-0.5" />
                </button>
                <button
                  className="btn-icon !p-2 text-ink-tertiary hover:text-[color:rgb(var(--red-text))] shrink-0"
                  aria-label={`Delete download of ${meta.title}`}
                  title="Delete download"
                  onClick={() => void removeDownload(meta.id)}
                >
                  <TrashIcon className="text-lg" />
                </button>
                <span className="list-sep" aria-hidden="true" />
              </div>
            ))}
          </div>
        </section>
      )}

      {topSongs.length > 0 && (
        <section className="mt-7 max-w-2xl mx-auto w-full">
          <h3 className="title-22 mb-2">Your top songs</h3>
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
        <section className="mt-7 max-w-2xl mx-auto w-full">
          <h3 className="title-22 mb-2">Recently played</h3>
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

      <section className="mt-7 max-w-2xl mx-auto w-full">
        <h3 className="title-22 mb-2 flex items-center gap-2">
          Liked songs
        </h3>
        {liked.length === 0 ? (
          <p className="text-[14px] leading-[19px] text-ink-secondary py-4">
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

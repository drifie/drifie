import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Segmented } from "../components/Cards";
import { Icon } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { Artwork, PageHeader, SectionHeader } from "../components/ui";
import { hashPin } from "../core/storage";
import type { ThemeMode } from "../core/types";
import { useJamStore } from "../store/jam";
import { useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";

const AVATARS = ["🎧", "🎵", "🌙", "🔥", "🦋", "🐼", "🪩", "🧊", "🌊", "🍒", "🍉", "⚡", "🪐", "🌴", "🎸", "💜"];

async function shrinkImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result ?? ""));
    fr.onerror = () => reject(new Error("read failed"));
    fr.readAsDataURL(file);
  });
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("decode failed"));
      im.src = dataUrl;
    });
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    const side = Math.min(img.width, img.height) || 1;
    const sx = (img.width - side) / 2;
    const sy = (img.height - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.86);
  } catch {
    return dataUrl;
  }
}

export function ProfilePage() {
  const navigate = useNavigate();
  const profile = useMusicStore((s) => s.profile);
  const liked = useMusicStore((s) => s.liked);
  const history = useMusicStore((s) => s.history);
  const downloads = useMusicStore((s) => s.downloads);
  const settings = useMusicStore((s) => s.settings);
  const queue = useMusicStore((s) => s.queue);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [pinA, setPinA] = useState("");
  const [pinB, setPinB] = useState("");
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const likedCount = Object.keys(liked).length;
  const totalPlays = history.reduce((n, h) => n + (h.plays || 0), 0);
  const top = useMemo(() => [...history].sort((a, b) => b.plays - a.plays).slice(0, 5), [history]);
  const recent = useMemo(() => history.slice(0, 5), [history]);
  const topTracks = useMemo(() => top.map((h) => h.track), [top]);
  const recentTracks = useMemo(() => recent.map((h) => h.track), [recent]);
  const hasPin = !!settings.lockHash;

  const saveName = () => {
    const clean = nameDraft.trim().slice(0, 28) || "Listener";
    setNameDraft(clean);
    useMusicStore.getState().updateProfile({ name: clean });
    if (useJamStore.getState().room) void useJamStore.getState().renameMe(clean);
    useMusicStore.getState().pushToast("Profile saved", "success");
  };

  const pickAvatar = (av: string) => {
    useMusicStore.getState().updateProfile({ avatar: av });
  };

  const onFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      useMusicStore.getState().pushToast("Pick an image file", "error");
      return;
    }
    try {
      const url = await shrinkImage(file);
      useMusicStore.getState().updateProfile({ avatar: url });
      useMusicStore.getState().pushToast("Photo updated", "success");
    } catch {
      useMusicStore.getState().pushToast("Couldn't read that photo", "error");
    }
  };

  const setTheme = (theme: ThemeMode) => useMusicStore.getState().setTheme(theme);

  const savePin = async () => {
    if (!/^\d{4}$/.test(pinA)) {
      setPinMsg("PIN must be exactly 4 digits");
      return;
    }
    if (pinA !== pinB) {
      setPinMsg("The two PINs don't match");
      return;
    }
    await useMusicStore.getState().setPin(pinA);
    setPinA("");
    setPinB("");
    setPinMsg("App lock is on. You'll be asked for this PIN next launch.");
  };

  const removePin = async () => {
    await useMusicStore.getState().setPin(null);
    setPinA("");
    setPinB("");
    setPinMsg("App lock removed.");
  };

  const busyLock = useJamStore((s) => s.room) ? true : false;

  return (
    <div className="page">
      <PageHeader eyebrow="Profile" title="Your corner of drifie" subtitle="Identity, taste stats, glass tint and app lock — all stored on this device." />

      <section className="profile-card glass glass--thick glass-spot">
        <div className="profile-card__avatar-wrap">
          <div className="profile-card__avatar" aria-hidden="true">{profile.avatar}</div>
          <button type="button" className="profile-card__cam glass glass--clear glass-spot" onClick={() => fileRef.current?.click()} aria-label="Upload profile photo">
            <Icon name="edit" size={17} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
        </div>
        <div className="profile-card__body">
          <div className="eyebrow">Display name</div>
          <div className="profile-card__name-row">
            <input
              className="field-input profile-card__name"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={28}
              placeholder="Your name"
              aria-label="Your name"
              autoComplete="off"
            />
            <button type="button" className="btn btn--accent btn--sm" onClick={saveName} disabled={!nameDraft.trim()}>
              <Icon name="check" size={16} />
              <span>Save</span>
            </button>
          </div>
          <div className="profile-card__avatars" role="group" aria-label="Pick an avatar">
            {AVATARS.map((a) => (
              <button
                key={a}
                type="button"
                className={"avatar-pick glass glass--clear" + (profile.avatar === a ? " is-active" : "")}
                onClick={() => pickAvatar(a)}
                aria-label={"Use avatar " + a}
                aria-pressed={profile.avatar === a}
              >
                {a}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="stat-grid" aria-label="Listening stats">
        {[
          { label: "Liked songs", value: likedCount, icon: "heart" as const, tone: "rose" },
          { label: "Played songs", value: history.length, icon: "music" as const, tone: "violet" },
          { label: "Total plays", value: totalPlays, icon: "play" as const, tone: "cyan" },
          { label: "In queue", value: queue.length, icon: "queue" as const, tone: "amber" },
          { label: "Offline saves", value: downloads.length, icon: "download" as const, tone: "rose" },
        ].map((s) => (
          <div key={s.label} className={"stat glass glass--thin glass-spot stat--" + s.tone}>
            <span className="stat__icon"><Icon name={s.icon} size={18} /></span>
            <span className="stat__value">{s.value}</span>
            <span className="stat__label">{s.label}</span>
          </div>
        ))}
      </section>

      <div className="profile-cols">
        <section className="glass glass--thick glass-spot glass-panel">
          <SectionHeader title="Liquid Glass" subtitle="Tune how the glass surfaces sit over your artwork" />
          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">Tint</span>
              <span className="setting-row__sub">Clear lets artwork shine through; tinted is frostier and easier to read.</span>
            </div>
            <span className="setting-row__value">{settings.tint}%</span>
          </div>
          <div className="tint-slider">
            <span className="tint-slider__cap">Clear</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.tint}
              onChange={(e) => useMusicStore.getState().setTint(Number(e.target.value))}
              aria-label="Liquid Glass tint"
              style={{ "--pct": settings.tint + "%" } as React.CSSProperties}
            />
            <span className="tint-slider__cap">Tinted</span>
          </div>
          <div className="tint-presets" role="group" aria-label="Tint presets">
            {[
              { v: 0, label: "Clear" },
              { v: 35, label: "Light frost" },
              { v: 70, label: "Frosted" },
              { v: 100, label: "Dense tint" },
            ].map((p) => (
              <button
                key={p.v}
                type="button"
                className={"tint-preset glass glass--thin glass-spot" + (Math.abs(settings.tint - p.v) < 6 ? " is-active" : "")}
                onClick={() => useMusicStore.getState().setTint(p.v)}
              >
                <span className="tint-preset__dot" style={{ background: "rgba(255,255,255," + (0.12 + p.v * 0.005) + ")" }} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          <div className="setting-divider" />

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">Appearance</span>
              <span className="setting-row__sub">System follows your phone's light or dark mode.</span>
            </div>
          </div>
          <Segmented
            label="Appearance"
            value={settings.theme}
            onChange={(v) => setTheme(v)}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </section>

        <section className="glass glass--thick glass-spot glass-panel">
          <SectionHeader title="App lock" subtitle="A 4-digit PIN protects drifie on this device" />
          {hasPin ? (
            <>
              <div className="lock-state glass glass--thin">
                <span className="lock-state__icon"><Icon name="lock" size={20} /></span>
                <div className="lock-state__text">
                  <strong>App lock is on</strong>
                  <span>Lock now, or set a new PIN below.</span>
                </div>
                <button
                  type="button"
                  className="btn btn--accent btn--sm"
                  onClick={() => useMusicStore.getState().lockNow()}
                >
                  <Icon name="lock" size={15} />
                  <span>Lock now</span>
                </button>
              </div>
              <div className="pin-form">
                <label className="field-label" htmlFor="pin-new">New PIN (optional)</label>
                <div className="pin-inputs">
                  <input
                    id="pin-new"
                    className="field-input pin-field"
                    value={pinA}
                    onChange={(e) => { setPinA(e.target.value.replace(/\D/g, "").slice(0, 4)); setPinMsg(null); }}
                    placeholder="••••"
                    inputMode="numeric"
                    type="password"
                    maxLength={4}
                    autoComplete="new-password"
                    aria-label="New 4-digit PIN"
                  />
                  <input
                    className="field-input pin-field"
                    value={pinB}
                    onChange={(e) => { setPinB(e.target.value.replace(/\D/g, "").slice(0, 4)); setPinMsg(null); }}
                    placeholder="Repeat"
                    inputMode="numeric"
                    type="password"
                    maxLength={4}
                    autoComplete="new-password"
                    aria-label="Repeat new PIN"
                  />
                  <button type="button" className="btn btn--glass btn--sm" onClick={() => void savePin()} disabled={pinA.length !== 4 || pinB.length !== 4}>
                    <span>Update PIN</span>
                  </button>
                </div>
                <button type="button" className="text-link text-link--danger" onClick={() => void removePin()}>
                  Turn off app lock
                </button>
              </div>
            </>
          ) : (
            <div className="pin-form">
              <div className="pin-inputs">
                <input
                  className="field-input pin-field"
                  value={pinA}
                  onChange={(e) => { setPinA(e.target.value.replace(/\D/g, "").slice(0, 4)); setPinMsg(null); }}
                  placeholder="4-digit PIN"
                  inputMode="numeric"
                  type="password"
                  maxLength={4}
                  autoComplete="new-password"
                  aria-label="Choose a 4-digit PIN"
                />
                <input
                  className="field-input pin-field"
                  value={pinB}
                  onChange={(e) => { setPinB(e.target.value.replace(/\D/g, "").slice(0, 4)); setPinMsg(null); }}
                  placeholder="Repeat"
                  inputMode="numeric"
                  type="password"
                  maxLength={4}
                  autoComplete="new-password"
                  aria-label="Repeat PIN"
                />
                <button type="button" className="btn btn--accent btn--sm" onClick={() => void savePin()} disabled={pinA.length !== 4 || pinB.length !== 4}>
                  <Icon name="lock" size={15} />
                  <span>Set PIN</span>
                </button>
              </div>
            </div>
          )}
          {pinMsg && <p className="pin-msg" role="status">{pinMsg}</p>}
          <p className="setting-note">
            The PIN is hashed and stored locally. drifie can't recover it — if you forget it, clearing the app's data resets the lock.
          </p>
        </section>
      </div>

      {top.length > 0 && (
        <section>
          <SectionHeader title="Your top songs" subtitle="From your on-device play counts" />
          <div className="track-list">
            {top.map((h, i) => (
              <TrackRow
                key={h.track.source + h.track.id}
                track={h.track}
                onPlay={() => playOrQueue(topTracks, i, { label: "Top songs" })}
                secondary={h.track.artist + " · " + h.plays + (h.plays === 1 ? " play" : " plays")}
              />
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <SectionHeader
            title="Recently played"
            action={<button type="button" className="text-link" onClick={() => navigate("/library?tab=recent")}>Open history</button>}
          />
          <div className="recent-strip">
            {recentTracks.map((t, i) => (
              <button key={t.source + t.id} type="button" className="recent-card glass glass--thin glass-spot" onClick={() => playOrQueue(recentTracks, i, { label: "Recently played" })}>
                <Artwork className="recent-card__art" src={t.thumbnail} alt="" />
                <span className="recent-card__title">{t.title}</span>
                <span className="recent-card__sub">{t.artist}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="page-foot">
        <span>drifie · liquid glass edition</span>
        <span>All playback history and downloads stay on this device.</span>
        {busyLock && (
          <span className="page-foot__jam">
            <Icon name="live" size={13} /> In a jam room — playback controls live on the Jam tab.
          </span>
        )}
      </footer>
    </div>
  );
}

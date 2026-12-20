import { NavLink } from "react-router-dom";
import { useJamStore } from "../store/jam";
import { useMusicStore } from "../store/music";
import { Icon, type IconName } from "./Icons";
import { BrandGlyph } from "./Vinyl";

const TABS: Array<{ to: string; label: string; icon: IconName; end?: boolean }> = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/search", label: "Search", icon: "search" },
  { to: "/jam", label: "Jam", icon: "jam" },
  { to: "/library", label: "Library", icon: "library" },
  { to: "/profile", label: "Profile", icon: "user" },
];

export function Sidebar() {
  const profile = useMusicStore((s) => s.profile);
  const playing = useMusicStore((s) => s.isPlaying);
  const track = useMusicStore((s) => s.queue[s.index] ?? null);
  const jamRoom = useJamStore((s) => s.room?.id ?? null);

  return (
    <aside className="sidebar glass glass--thick" aria-label="Main navigation">
      <NavLink to="/" className="sidebar__brand" aria-label="drifie home">
        <span className="brand-mark">
          <BrandGlyph size={26} />
        </span>
        <span className="brand-text">
          <span className="brand-text__name">drifie</span>
          <span className="brand-text__tag">music, together</span>
        </span>
      </NavLink>

      <nav className="sidebar__nav">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => "side-link" + (isActive ? " is-active" : "")}>
            <span className="side-link__icon">
              <Icon name={t.icon} size={21} />
            </span>
            <span className="side-link__label">{t.label}</span>
            {t.icon === "jam" && jamRoom && <span className="side-link__badge">{jamRoom}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar__spacer" />

      {track && (
        <div className="sidebar__now">
          <div className="sidebar__now-head">
            <span className="eyebrow">Now playing</span>
            {playing && <span className="live-dot" />}
          </div>
          <div className="sidebar__now-title">{track.title}</div>
          <div className="sidebar__now-sub">{track.artist}</div>
        </div>
      )}

      <NavLink to="/profile" className="sidebar__profile glass glass--clear glass-spot">
        <span className="avatar avatar--sm" aria-hidden="true">
          {profile.avatar}
        </span>
        <span className="sidebar__profile-text">
          <span className="sidebar__profile-name">{profile.name}</span>
          <span className="sidebar__profile-sub">View profile</span>
        </span>
        <Icon name="chevronRight" size={16} />
      </NavLink>
    </aside>
  );
}

export function TabBar() {
  const jamRoom = useJamStore((s) => s.room?.id ?? null);
  return (
    <nav className="tabbar glass glass--thick" aria-label="Main navigation">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) => "tab" + (isActive ? " is-active" : "")}
        >
          <span className="tab__icon">
            <Icon name={t.icon} size={22} />
            {t.icon === "jam" && jamRoom && <span className="tab__dot" />}
          </span>
          <span className="tab__label">{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

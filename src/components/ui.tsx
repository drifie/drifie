import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { sourceLabel } from "../core/format";
import type { Track } from "../core/types";
import { Icon, type IconName } from "./Icons";

export function Artwork({
  src,
  alt,
  className,
  style,
  eager,
}: {
  src?: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (!src || failed) {
    return (
      <div className={"artwork artwork--fallback " + (className ?? "")} style={style} role="img" aria-label={alt ?? "No artwork"}>
        <Icon name="music" size={22} />
      </div>
    );
  }
  return (
    <img
      className={"artwork " + (className ?? "")}
      style={style}
      src={src}
      alt={alt ?? ""}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function Equalizer({ playing, className }: { playing: boolean; className?: string }) {
  return (
    <span className={"eq " + (playing ? "is-playing" : "is-paused") + (className ? " " + className : "")} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return <span className={"spinner " + (className ?? "")} style={{ width: size, height: size }} role="status" aria-label="Loading" />;
}

export function SourceBadge({ track, short }: { track: Track; short?: boolean }) {
  const text = short ? sourceLabel(track.source) : sourceLabel(track.source) + (track.quality ? " · " + track.quality : "");
  return <span className={"src-badge src-badge--" + track.source}>{text}</span>;
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  leading,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  leading?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head__lead">
        {leading}
        <div className="page-head__text">
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1 className="page-head__title">{title}</h1>
          {subtitle && <p className="page-head__sub">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="page-head__actions">{actions}</div>}
    </header>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div className="section-head__text">
        <h2 className="section-head__title">{title}</h2>
        {subtitle && <p className="section-head__sub">{subtitle}</p>}
      </div>
      {action && <div className="section-head__action">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon = "music",
  title,
  text,
  action,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty glass glass--thin glass-spot">
      <div className="empty__icon">
        <Icon name={icon} size={30} />
      </div>
      <h3 className="empty__title">{title}</h3>
      {text && <p className="empty__text">{text}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}

export function SkeletonCards({ count = 6 }: { count?: number }) {
  return (
    <div className="hscroll hscroll--skeleton" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div className="sk-card" key={i}>
          <div className="sk sk--art" />
          <div className="sk sk--line" style={{ width: "78%" }} />
          <div className="sk sk--line sk--short" style={{ width: "52%" }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <div className="skeleton-rows" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div className="sk-row" key={i}>
          <div className="sk sk--thumb" />
          <div className="sk-row__text">
            <div className="sk sk--line" style={{ width: 46 + ((i * 17) % 28) + "%" }} />
            <div className="sk sk--line sk--short" style={{ width: 28 + ((i * 11) % 18) + "%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div className="loading-block">
      <Spinner size={22} />
      <span>{label}…</span>
    </div>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  active,
  disabled,
  filled,
  className,
  size = 20,
  children,
}: {
  icon: IconName;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  filled?: boolean;
  className?: string;
  size?: number;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={
        "icon-btn glass glass--clear glass-spot" +
        (active ? " is-active" : "") +
        (children ? " icon-btn--wide" : "") +
        (className ? " " + className : "")
      }
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={size} filled={filled} />
      {children}
    </button>
  );
}

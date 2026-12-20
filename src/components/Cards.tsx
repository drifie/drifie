import type { ReactNode } from "react";
import { Icon } from "./Icons";
import { Artwork } from "./ui";

export function ArtCard({
  image,
  title,
  subtitle,
  onOpen,
  onPlay,
  round = false,
  badge,
  size = "md",
}: {
  image?: string;
  title: string;
  subtitle?: string;
  onOpen?: () => void;
  onPlay?: () => void;
  round?: boolean;
  badge?: ReactNode;
  size?: "sm" | "md";
}) {
  return (
    <div className={"art-card art-card--" + size + (round ? " art-card--round" : "")}>
      <div className="art-card__cover">
        <button type="button" className="art-card__open" onClick={onOpen} aria-label={"Open " + title} disabled={!onOpen}>
          <Artwork className="art-card__art" src={image} alt="" />
        </button>
        {badge && <span className="art-card__badge">{badge}</span>}
        {onPlay && (
          <button type="button" className="art-card__play glass glass--clear glass-spot" onClick={onPlay} aria-label={"Play " + title}>
            <Icon name="play" size={18} />
          </button>
        )}
      </div>
      <button type="button" className="art-card__text" onClick={onOpen} disabled={!onOpen}>
        <span className="art-card__title">{title}</span>
        {subtitle && <span className="art-card__sub">{subtitle}</span>}
      </button>
    </div>
  );
}

export function HScroll({ children }: { children: ReactNode }) {
  return <div className="hscroll">{children}</div>;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string; count?: number | string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented glass glass--thin" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          className={"segmented__item" + (value === o.value ? " is-active" : "")}
          onClick={() => onChange(o.value)}
        >
          <span>{o.label}</span>
          {o.count != null && <span className="segmented__count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

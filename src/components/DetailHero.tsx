import type { ReactNode } from "react";
import { Icon } from "./Icons";
import { Artwork } from "./ui";

export function DetailHero({
  kind,
  image,
  title,
  subtitle,
  meta,
  round = false,
  onBack,
  onPlay,
  onShuffle,
  playLabel = "Play all",
  children,
}: {
  kind: string;
  image?: string;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  round?: boolean;
  onBack: () => void;
  onPlay?: () => void;
  onShuffle?: () => void;
  playLabel?: string;
  children?: ReactNode;
}) {
  return (
    <section className={"detail-hero glass glass--thick glass-spot" + (round ? " detail-hero--round" : "")}>
      <button type="button" className="icon-btn glass glass--clear glass-spot detail-hero__back" onClick={onBack} aria-label="Go back">
        <Icon name="chevronLeft" size={22} />
      </button>
      <div className="detail-hero__art-wrap">
        <Artwork className="detail-hero__art" src={image} alt={title + " artwork"} eager />
        <span className="detail-hero__sheen" aria-hidden="true" />
      </div>
      <div className="detail-hero__body">
        <div className="eyebrow">{kind}</div>
        <h1 className="detail-hero__title">{title}</h1>
        {subtitle && <p className="detail-hero__sub">{subtitle}</p>}
        {meta && <div className="detail-hero__meta">{meta}</div>}
        {(onPlay || onShuffle) && (
          <div className="detail-hero__actions">
            {onPlay && (
              <button type="button" className="btn btn--accent" onClick={onPlay}>
                <Icon name="play" size={18} />
                <span>{playLabel}</span>
              </button>
            )}
            {onShuffle && (
              <button type="button" className="btn btn--glass" onClick={onShuffle}>
                <Icon name="shuffle" size={18} />
                <span>Shuffle</span>
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

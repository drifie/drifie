interface GlyphProps {
  size?: number;
  className?: string;
}

// drifie mark: a centre dot with two offset "drift" wave arcs.
export function BrandGlyph({ size = 28, className }: GlyphProps) {
  return (
    <svg
      className={className ? "brand-glyph " + className : "brand-glyph"}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="2.7" fill="currentColor" />
      <path d="M16 9.4a6.6 6.6 0 0 1 6.6 6.6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 22.6a6.6 6.6 0 0 1-6.6-6.6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 5.2A10.8 10.8 0 0 1 26.8 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.72" />
      <path d="M16 26.8A10.8 10.8 0 0 1 5.2 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.72" />
    </svg>
  );
}

export function VinylDisc({
  spinning,
  className,
}: {
  spinning: boolean;
  className?: string;
}) {
  return (
    <div className={"vinyl " + (spinning ? "is-spinning" : "is-paused") + (className ? " " + className : "")}>
      <div className="vinyl__rotor">
        <div className="vinyl__grooves" />
        <div className="vinyl__marks" />
        <div className="vinyl__label">
          <BrandGlyph className="vinyl__glyph" size={40} />
          <span className="vinyl__label-ring" />
        </div>
      </div>
      <div className="vinyl__sheen" />
      <div className="vinyl__spindle" />
    </div>
  );
}

export function BrandVinyl({ size = 132, spinning = true }: { size?: number; spinning?: boolean }) {
  return (
    <div className="brand-vinyl" style={{ width: size, height: size }}>
      <div className="brand-vinyl__halo" />
      <VinylDisc spinning={spinning} />
    </div>
  );
}

export function Tonearm({ className }: { className?: string }) {
  return (
    <div className={"tonearm " + (className ?? "")} aria-hidden="true">
      <svg viewBox="0 0 100 220" width="100%" height="100%">
        <defs>
          <linearGradient id="armMetal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6f6fb" />
            <stop offset="0.45" stopColor="#bcbccd" />
            <stop offset="1" stopColor="#75758a" />
          </linearGradient>
        </defs>
        <circle cx="76" cy="26" r="18" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.5)" strokeWidth="2" />
        <circle cx="76" cy="26" r="7" fill="url(#armMetal)" />
        <path d="M76 26 L34 148" stroke="rgba(0,0,0,0.35)" strokeWidth="11" strokeLinecap="round" />
        <path d="M76 26 L34 148" stroke="url(#armMetal)" strokeWidth="8" strokeLinecap="round" />
        <path d="M73 25 L31 147" stroke="rgba(255,255,255,0.55)" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="rotate(20 34 148)">
          <rect x="17" y="140" width="34" height="48" rx="9" fill="url(#armMetal)" stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" />
          <rect x="23" y="176" width="22" height="11" rx="4.5" fill="var(--accent)" />
          <rect x="27" y="150" width="14" height="3" rx="1.5" fill="rgba(0,0,0,0.22)" />
        </g>
      </svg>
    </div>
  );
}

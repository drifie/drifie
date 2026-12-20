import type { CSSProperties } from "react";
import { hashHue } from "../core/format";
import { useMusicStore } from "../store/music";

// Fixed aurora backdrop. The palette follows the chosen glass tint and
// shifts a few degrees with each playing track so the room changes mood.
export function AmbientBackdrop() {
  const trackId = useMusicStore((s) => s.queue[s.index]?.id ?? "");
  const hueShift = (hashHue(trackId || "drifie") % 37) - 18;
  return (
    <div className="ambient" aria-hidden="true" style={{ "--track-hue": hueShift + "deg" } as CSSProperties}>
      <div className="ambient__base" />
      <div className="ambient__blobs">
        <div className="ambient__blob ambient__blob--a" />
        <div className="ambient__blob ambient__blob--b" />
        <div className="ambient__blob ambient__blob--c" />
      </div>
      <div className="ambient__grain" />
      <div className="ambient__vignette" />
    </div>
  );
}

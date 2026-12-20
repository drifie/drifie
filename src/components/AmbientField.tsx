import React from "react";
import { useJamStore } from "../lib/store";

/**
 * Coloured light field that sits behind the whole app. Two huge, heavily
 * blurred copies of the current artwork drift slowly in opposite corners
 * plus two brand-tinted blobs; the Liquid Glass surfaces above refract and
 * disperse this light, so the prism look stays visible on any page.
 * Nothing playing = only the quiet brand glow.
 */
export default function AmbientField() {
  const room = useJamStore((s) => s.room);
  const personalQueue = useJamStore((s) => s.personalQueue);
  const personalIdx = useJamStore((s) => s.personalIdx);
  const track = room
    ? room.queue.find((t) => t.id === room.currentTrackId) ?? null
    : personalIdx >= 0
      ? personalQueue[personalIdx] ?? null
      : null;
  const art = track?.thumbnail || null;
  return (
    <div className="ambient-field" aria-hidden="true">
      {art && <img src={art} alt="" className="ambient-art a1" draggable={false} />}
      {art && <img src={art} alt="" className="ambient-art a2" draggable={false} />}
      <span className="ambient-blob b1" />
      <span className="ambient-blob b2" />
    </div>
  );
}

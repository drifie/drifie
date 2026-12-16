import React from "react";
import { useJamStore } from "../lib/store";
import { PlayIcon, HeartIcon } from "../components/icons";

export default function LikedSongs() {
  const liked = useJamStore((s) => s.liked);
  const personalAdd = useJamStore((s) => s.personalAdd);
  const toggleLike = useJamStore((s) => s.toggleLike);

  return (
    <div className="pt-2">
      <h2 className="text-[28px] sm:text-[34px] font-bold tracking-tight text-ink-primary mb-1">
        Liked Songs
      </h2>
      <p className="text-ink-secondary mb-6">
        {liked.length === 0
          ? "Songs you like will show up here."
          : `${liked.length} song${liked.length === 1 ? "" : "s"}`}
      </p>

      {liked.length === 0 ? (
        <div className="glass rounded-[12px] py-14 px-6 text-center">
          <HeartIcon className="text-4xl text-ink-tertiary mx-auto block mb-3" />
          <p className="text-ink-primary font-semibold mb-1">No liked songs yet</p>
          <p className="text-sm text-ink-secondary">
            Tap the heart on the player bar to save a song here.
          </p>
        </div>
      ) : (
        <div>
          {liked.map((t) => (
            <article
              key={t.id}
              className="grid grid-cols-[1fr_auto_auto] gap-3 items-center px-2 py-2.5 border-b border-black/[0.06] dark:border-white/10 hover:bg-black/[0.03] group cursor-pointer"
              onDoubleClick={() => personalAdd(t, true)}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="relative block w-12 h-12 rounded-[10px] overflow-hidden ring-1 ring-black/10 dark:ring-white/10 shrink-0 bg-black/5 dark:bg-white/10">
                  <img
                    src={t.thumbnail}
                    alt=""
                    className="absolute inset-0 block h-full w-full object-cover"
                  />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium text-ink-primary" title={t.title}>
                    {t.title}
                  </div>
                  <div className="text-sm text-ink-secondary truncate" title={t.artist}>
                    {t.artist}
                  </div>
                </div>
              </div>
              <span className="text-xs text-ink-secondary tabular-nums">
                {Math.floor((t.durationSec || 0) / 60)}:
                {((t.durationSec || 0) % 60).toString().padStart(2, "0")}
              </span>
              <div className="flex items-center gap-1">
                <button
                  className="btn-circle-md w-9 h-9"
                  onClick={() => personalAdd(t, true)}
                  aria-label={`Play ${t.title}`}
                >
                  <PlayIcon className="text-base ml-0.5" />
                </button>
                <button
                  className="btn-icon !p-2 !text-brand"
                  onClick={() => toggleLike(t)}
                  aria-label={`Remove ${t.title} from Liked Songs`}
                  title="Remove from Liked Songs"
                >
                  <HeartIcon className="text-base" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

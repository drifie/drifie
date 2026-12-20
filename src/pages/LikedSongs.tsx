import React from "react";
import { useJamStore } from "../lib/store";
import { PlayIcon, HeartIcon } from "../components/icons";

export default function LikedSongs() {
  const liked = useJamStore((s) => s.liked);
  const personalAdd = useJamStore((s) => s.personalAdd);
  const toggleLike = useJamStore((s) => s.toggleLike);

  return (
    <div>
      <div className="pt-[14px] pb-4">
        <h2 className="large-title !p-0">Liked Songs</h2>
        <p className="large-subtitle">
          {liked.length === 0
            ? "Songs you like will show up here."
            : `${liked.length} song${liked.length === 1 ? "" : "s"}`}
        </p>
      </div>

      {liked.length === 0 ? (
        <div className="empty-wrap">
          <div className="empty-icon">
            <HeartIcon className="text-[26px]" />
          </div>
          <p className="empty-title">No liked songs yet</p>
          <p className="empty-msg">Tap the heart on the player bar to save a song here.</p>
        </div>
      ) : (
        <div>
          {liked.map((t) => (
            <article
              key={t.id}
              className="relative flex items-center gap-3 min-h-[64px] py-[13px] group press cursor-pointer"
              onDoubleClick={() => personalAdd(t, true)}
            >
              <span className="thumb-36">
                <img
                  src={t.thumbnail}
                  alt=""
                  className="absolute inset-0 block h-full w-full object-cover"
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="row-title truncate" title={t.title}>
                  {t.title}
                </div>
                <div className="row-sub truncate" title={t.artist}>
                  {t.artist}
                </div>
              </div>
              <span className="row-meta shrink-0">
                {Math.floor((t.durationSec || 0) / 60)}:
                {((t.durationSec || 0) % 60).toString().padStart(2, "0")}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  className="btn-circle btn-circle-md w-9 h-9"
                  onClick={() => personalAdd(t, true)}
                  aria-label={`Play ${t.title}`}
                >
                  <PlayIcon className="text-base ml-0.5" />
                </button>
                <button
                  className="btn-icon !p-2 text-accent-text"
                  onClick={() => toggleLike(t)}
                  aria-label={`Remove ${t.title} from Liked Songs`}
                  title="Remove from Liked Songs"
                >
                  <HeartIcon className="text-base" />
                </button>
              </div>
              <span className="list-sep" aria-hidden="true" />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

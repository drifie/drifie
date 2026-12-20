import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Segmented } from "../components/Cards";
import { Icon } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { Artwork, EmptyState, PageHeader, SectionHeader, SourceBadge, Spinner } from "../components/ui";
import { formatBytes } from "../core/downloads";
import { formatTime } from "../core/storage";
import { trackKey } from "../core/track";
import type { Track } from "../core/types";
import { likedList, useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";
import { useJamStore } from "../store/jam";

type LibTab = "liked" | "recent" | "downloads" | "queue";

const TABS: LibTab[] = ["liked", "recent", "downloads", "queue"];

function isTab(v: string | null): v is LibTab {
  return !!v && (TABS as string[]).includes(v);
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return mins + "m ago";
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + "h ago";
  const days = Math.floor(hrs / 24);
  if (days < 30) return days + "d ago";
  return new Date(ts).toLocaleDateString();
}

export function LibraryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get("tab");
  const tab: LibTab = isTab(rawTab) ? rawTab : "liked";
  const setTab = (t: LibTab) => setParams({ tab: t }, { replace: true });

  const liked = useMusicStore((s) => s.liked);
  const history = useMusicStore((s) => s.history);
  const downloads = useMusicStore((s) => s.downloads);
  const busy = useMusicStore((s) => s.busyDownloads);
  const queue = useMusicStore((s) => s.queue);
  const index = useMusicStore((s) => s.index);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const jamMode = useMusicStore((s) => s.jamMode);
  const jamRoomId = useMusicStore((s) => s.jamRoomId);
  const jamRoom = useJamStore((s) => s.room);
  const current = queue[index] ?? null;

  const likedEntries = useMemo(() => likedList(liked), [liked]);
  const likedTracks = useMemo(() => likedEntries.map((e) => e.track), [likedEntries]);
  const historyList = useMemo(() => history.map((h) => h.track), [history]);
  const totalSize = useMemo(() => downloads.reduce((n, d) => n + (d.size || 0), 0), [downloads]);
  const working = Object.entries(busy).filter(([, v]) => v === "working");

  const isCurrent = (t: Track) => !!current && current.source === t.source && current.id === t.id;

  const playAll = (list: Track[], label: string, shuffle = false) => {
    if (!list.length) return;
    if (shuffle) playOrQueue(list, Math.floor(Math.random() * list.length), { shuffle: true, label });
    else playOrQueue(list, 0, { label });
  };

  return (
    <div className="page">
      <PageHeader eyebrow="Library" title="Everything you keep" subtitle="Liked songs, listening history, offline saves and the play queue." />

      <Segmented
        label="Library sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "liked", label: "Liked", count: likedTracks.length },
          { value: "recent", label: "Recent", count: history.length },
          { value: "downloads", label: "Offline", count: downloads.length },
          { value: "queue", label: "Queue", count: queue.length },
        ]}
      />

      {tab === "liked" && (
        <section className="lib-panel">
          {likedTracks.length === 0 ? (
            <EmptyState
              icon="heart"
              title="No liked songs yet"
              text="Tap the heart on any track and it lands here for quick access."
              action={
                <button type="button" className="btn btn--accent btn--sm" onClick={() => navigate("/search")}>
                  <Icon name="search" size={16} />
                  <span>Discover music</span>
                </button>
              }
            />
          ) : (
            <>
              <SectionHeader
                title={likedTracks.length + (likedTracks.length === 1 ? " liked song" : " liked songs")}
                subtitle="Synced on this device"
                action={
                  <div className="head-actions">
                    <button type="button" className="btn btn--accent btn--sm" onClick={() => playAll(likedTracks, "Liked Songs")}>
                      <Icon name="play" size={15} />
                      <span>Play</span>
                    </button>
                    <button type="button" className="btn btn--glass btn--sm" onClick={() => playAll(likedTracks, "Liked Songs", true)}>
                      <Icon name="shuffle" size={15} />
                      <span>Shuffle</span>
                    </button>
                  </div>
                }
              />
              <div className="track-list">
                {likedTracks.map((t, i) => (
                  <TrackRow
                    key={trackKey(t)}
                    track={t}
                    active={isCurrent(t)}
                    playing={isPlaying}
                    onPlay={() => playOrQueue(likedTracks, i, { label: "Liked Songs" })}
                    secondary={t.artist + (t.album ? " · " + t.album : "")}
                    showSource
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {tab === "recent" && (
        <section className="lib-panel">
          {history.length === 0 ? (
            <EmptyState icon="clock" title="Nothing played yet" text="Tracks you listen to show up here with play counts." />
          ) : (
            <>
              <SectionHeader
                title={history.length + (history.length === 1 ? " recent track" : " recent tracks")}
                subtitle="Stored only on this device"
                action={
                  <div className="head-actions">
                    <button type="button" className="btn btn--accent btn--sm" onClick={() => playAll(historyList, "Recently played")}>
                      <Icon name="play" size={15} />
                      <span>Play</span>
                    </button>
                    <button type="button" className="btn btn--glass btn--sm" onClick={() => useMusicStore.getState().clearHistory()}>
                      <Icon name="trash" size={15} />
                      <span>Clear</span>
                    </button>
                  </div>
                }
              />
              <div className="track-list">
                {history.map((h, i) => (
                  <TrackRow
                    key={trackKey(h.track)}
                    track={h.track}
                    active={isCurrent(h.track)}
                    playing={isPlaying}
                    onPlay={() => playOrQueue(historyList, i, { label: "Recently played" })}
                    secondary={
                      h.track.artist + " · " + h.plays + (h.plays === 1 ? " play" : " plays") + " · " + timeAgo(h.lastAt)
                    }
                    trailing={
                      <button
                        type="button"
                        className="row-btn row-btn--danger"
                        onClick={() => useMusicStore.getState().removeHistory(h.track.id)}
                        aria-label={"Remove " + h.track.title + " from history"}
                      >
                        <Icon name="x" size={17} />
                      </button>
                    }
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {tab === "downloads" && (
        <section className="lib-panel">
          <div className="storage-card glass glass--thick glass-spot">
            <div className="storage-card__icon"><Icon name="download" size={24} /></div>
            <div className="storage-card__text">
              <div className="eyebrow">Offline storage</div>
              <div className="storage-card__title">{downloads.length ? formatBytes(totalSize) : "Nothing saved yet"}</div>
              <div className="storage-card__sub">
                {downloads.length} {downloads.length === 1 ? "track" : "tracks"} saved for offline listening
                {working.length > 0 ? " · saving " + working.length + "…" : ""}
              </div>
            </div>
            {downloads.length > 0 && (
              <button type="button" className="btn btn--glass btn--sm" onClick={() => void useMusicStore.getState().clearDownloads()}>
                <Icon name="trash" size={15} />
                <span>Clear all</span>
              </button>
            )}
          </div>

          {working.length > 0 && (
            <div className="saving-strip glass glass--thin">
              <Spinner size={16} />
              <span>Saving {working.length} {working.length === 1 ? "track" : "tracks"} for offline…</span>
            </div>
          )}

          {downloads.length === 0 && working.length === 0 ? (
            <EmptyState
              icon="download"
              title="No offline tracks"
              text="Open any track in the player and hit Save to keep it on this device. Bundled tracks like Rajneeti already play offline."
            />
          ) : (
            <div className="track-list">
              {downloads.map((d) => {
                const t = d.track;
                return (
                  <div key={d.id} className={"dl-row glass glass--thin glass-spot" + (isCurrent(t) ? " is-active" : "")}>
                    <button
                      type="button"
                      className="dl-row__main"
                      onClick={() => playOrQueue([t], 0, { label: "Offline" })}
                      aria-label={"Play " + t.title + " offline"}
                    >
                      <span className="dl-row__art">
                        <Artwork src={t.thumbnail} alt="" />
                        <span className="dl-row__badge"><Icon name="check" size={12} /></span>
                      </span>
                      <span className="dl-row__meta">
                        <span className="dl-row__title">{t.title}</span>
                        <span className="dl-row__sub">
                          {t.artist} · {formatBytes(d.size)} · saved {timeAgo(d.savedAt)}
                        </span>
                      </span>
                    </button>
                    <span className="dl-row__format"><SourceBadge track={t} short /></span>
                    <div className="dl-row__actions">
                      <button
                        type="button"
                        className="row-btn"
                        onClick={() => playOrQueue([t], 0, { label: "Offline" })}
                        aria-label={"Play " + t.title}
                      >
                        <Icon name="play" size={18} />
                      </button>
                      <button
                        type="button"
                        className="row-btn row-btn--danger"
                        onClick={() => void useMusicStore.getState().removeDownload(d.id)}
                        aria-label={"Delete download of " + t.title}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "queue" && (
        <section className="lib-panel">
          {jamMode !== "none" && jamRoom && (
            <div className="notice glass glass--thin">
              <Icon name={jamMode === "host" ? "crown" : "live"} size={18} />
              <span>
                {jamMode === "host"
                  ? "You're hosting jam " + jamRoom.id + ". Everyone hears what you play — reorder or jump tracks here."
                  : "You're listening in jam " + jamRoom.id + ". The host controls playback; the queue below is what's coming up."}
              </span>
              <button type="button" className="btn btn--glass btn--sm" onClick={() => navigate("/jam/" + (jamRoomId ?? jamRoom.id))}>
                <span>Open room</span>
              </button>
            </div>
          )}

          {queue.length === 0 ? (
            <EmptyState
              icon="queue"
              title="Your queue is empty"
              text="Play a track or add songs with the plus button to line up what's next."
              action={
                <button type="button" className="btn btn--accent btn--sm" onClick={() => navigate("/search")}>
                  <Icon name="search" size={16} />
                  <span>Find music</span>
                </button>
              }
            />
          ) : (
            <>
              <SectionHeader
                title={queue.length + (queue.length === 1 ? " track in queue" : " tracks in queue")}
                subtitle={jamMode === "host" ? "Host controls active" : jamMode === "listener" ? "Read-only while synced to host" : "Upcoming tracks"}
                action={
                  queue.length > 1 && jamMode === "none" ? (
                    <button type="button" className="btn btn--glass btn--sm" onClick={() => useMusicStore.getState().clearUpcoming()}>
                      <Icon name="trash" size={15} />
                      <span>Clear upcoming</span>
                    </button>
                  ) : undefined
                }
              />
              <div className="track-list">
                {queue.map((t, i) => {
                  const cur = i === index;
                  const locked = jamMode === "listener";
                  const isHost = jamMode === "host";
                  const canJump = !locked && !cur;
                  const onJump = () => {
                    if (!canJump) return;
                    if (isHost) void useJamStore.getState().hostJump(t.id);
                    else useMusicStore.getState().jumpTo(i);
                  };
                  const move = (dir: "up" | "down") => {
                    if (locked) return;
                    if (isHost) {
                      void useJamStore.getState().hostMove(t.id, dir);
                    } else {
                      const to = dir === "up" ? i - 1 : i + 1;
                      if (to >= 0 && to < queue.length) useMusicStore.getState().moveQueueItem(i, to);
                    }
                  };
                  const remove = () => {
                    if (locked) return;
                    if (isHost) void useJamStore.getState().hostRemove(t.id);
                    else useMusicStore.getState().removeFromQueue(i);
                  };
                  return (
                    <TrackRow
                      key={trackKey(t) + ":" + i}
                      track={t}
                      active={cur}
                      playing={isPlaying}
                      onPlay={onJump}
                      hideLike
                      hideAdd
                      secondary={(cur ? "Now playing · " : i + 1 + " · ") + t.artist + (t.durationSec ? " · " + formatTime(t.durationSec * 1000) : "")}
                      trailing={
                        !locked && (
                          <>
                            <button type="button" className="row-btn" disabled={i === 0} onClick={() => move("up")} aria-label={"Move " + t.title + " up"}>
                              <Icon name="arrowUp" size={17} />
                            </button>
                            <button type="button" className="row-btn" disabled={i === queue.length - 1} onClick={() => move("down")} aria-label={"Move " + t.title + " down"}>
                              <Icon name="arrowDown" size={17} />
                            </button>
                            {!cur && (
                              <button type="button" className="row-btn row-btn--danger" onClick={remove} aria-label={"Remove " + t.title + " from queue"}>
                                <Icon name="x" size={17} />
                              </button>
                            )}
                          </>
                        )
                      }
                    />
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

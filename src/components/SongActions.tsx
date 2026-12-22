// Shared song actions: long-press context menu (liquid glass sheet), the
// "Add to playlist" picker, a small toast, and the animated now-playing bars.
// Mounted once in AppShell (<SongActionsHost />).
import React from "react";
import { create } from "zustand";
import { useNavigate } from "react-router-dom";
import type { Track } from "../lib/types";
import { useJamStore } from "../lib/store";
import { useLibrary, PLAYLIST_COLORS, primaryArtist } from "../lib/library";
import { searchJioSaavnArtists } from "../lib/jiosaavn";
import { hapticLight } from "../lib/motion";
import { useModalDock } from "../lib/dock";
import { HeartIcon, QueueIcon, PlusIcon, CheckIcon } from "./icons";

// ---------------------------------------------------------------- stores

interface SongMenuState {
  track: Track | null;
  pickPlaylist: Track | null;
  open: (t: Track) => void;
  openPlaylistPicker: (t: Track) => void;
  close: () => void;
}

export const useSongMenu = create<SongMenuState>((set) => ({
  track: null,
  pickPlaylist: null,
  open: (t) => set({ track: t, pickPlaylist: null }),
  openPlaylistPicker: (t) => set({ track: null, pickPlaylist: t }),
  close: () => set({ track: null, pickPlaylist: null }),
}));

interface ToastState {
  msg: string | null;
  id: number;
  show: (m: string) => void;
}

const useToast = create<ToastState>((set, get) => ({
  msg: null,
  id: 0,
  show: (m) => {
    const id = get().id + 1;
    set({ msg: m, id });
    window.setTimeout(() => {
      if (useToast.getState().id === id) set({ msg: null });
    }, 1700);
  },
}));

export function toast(msg: string): void {
  useToast.getState().show(msg);
}

/** Id of the song playing right now (personal queue or jam). */
export function useCurrentTrackId(): string | null {
  return useJamStore((s) => {
    if (s.room?.currentTrackId) return s.room.currentTrackId;
    return s.personalIdx >= 0 ? s.personalQueue[s.personalIdx]?.id ?? null : null;
  });
}

/** Animated equalizer bars shown on the playing song's artwork. */
export function NowPlayingBars({ playing }: { playing: boolean }) {
  return (
    <span className="np-bars" data-playing={playing} aria-label="Now playing">
      <i />
      <i />
      <i />
    </span>
  );
}

// ---------------------------------------------------------------- actions

export function useSongActions() {
  const nav = useNavigate();
  const personalAdd = useJamStore((s) => s.personalAdd);
  const personalPlayNext = useJamStore((s) => s.personalPlayNext);
  const toggleLike = useJamStore((s) => s.toggleLike);
  return {
    playNext(t: Track) {
      personalPlayNext(t);
      toast("Playing next");
    },
    addToQueue(t: Track) {
      personalAdd(t, false);
      toast("Added to Queue");
    },
    toggleFavourite(t: Track) {
      const was = useJamStore.getState().liked.some((x) => x.id === t.id);
      toggleLike(t);
      toast(was ? "Removed from Favourites" : "Added to Favourites");
    },
    async goToArtist(t: Track) {
      const name = primaryArtist(t.artist);
      try {
        const hit = (await searchJioSaavnArtists(name, 1))[0];
        if (hit?.id) {
          nav(`/artist/${hit.id}`);
          return;
        }
      } catch {
        /* fall through */
      }
      nav(`/library/artist/${encodeURIComponent(name)}`);
    },
    goToAlbum(t: Track) {
      if (t.albumId) nav(`/album/${t.albumId}`);
    },
  };
}

// ---------------------------------------------------------------- host

export function SongActionsHost() {
  return (
    <>
      <SongMenuSheet />
      <PlaylistPickerSheet />
      <Toast />
    </>
  );
}

function Toast() {
  const msg = useToast((s) => s.msg);
  const id = useToast((s) => s.id);
  if (!msg) return null;
  return (
    <div
      key={id}
      className="fixed left-1/2 z-[95] -translate-x-1/2 lg rounded-full px-4 h-10 flex items-center gap-2 text-[14px] font-semibold text-ink-primary anim-toast pointer-events-none"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 150px)" }}
      role="status"
    >
      <CheckIcon className="text-accent-text text-base" />
      {msg}
    </div>
  );
}

function Sheet({ onClose, children, label }: { onClose: () => void; children: React.ReactNode; label: string }) {
  useModalDock();
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center" role="dialog" aria-label={label}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40 anim-fade-in" onClick={onClose} />
      <div
        className="relative w-full max-w-md mx-3 lg rounded-[28px] p-2 anim-sheet-up"
        style={{ marginBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
      >
        {children}
      </div>
    </div>
  );
}

function MenuItem({ label, onClick, icon, disabled }: { label: string; onClick: () => void; icon: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full flex items-center justify-between gap-3 h-12 px-4 rounded-[18px] text-left text-[16px] text-ink-primary disabled:opacity-40 active:bg-white/10 transition-colors"
    >
      <span>{label}</span>
      <span className="text-ink-secondary text-[18px] flex items-center">{icon}</span>
    </button>
  );
}

function SongMenuSheet() {
  const track = useSongMenu((s) => s.track);
  const close = useSongMenu((s) => s.close);
  const openPicker = useSongMenu((s) => s.openPlaylistPicker);
  const liked = useJamStore((s) => s.liked);
  const a = useSongActions();
  if (!track) return null;
  const fav = liked.some((t) => t.id === track.id);
  const run = (fn: () => void) => () => {
    hapticLight("selection");
    close();
    fn();
  };
  return (
    <Sheet onClose={close} label={`${track.title} actions`}>
      <div className="flex items-center gap-3 px-3 pt-2 pb-3">
        <img src={track.thumbnail} alt="" className="w-11 h-11 rounded-[8px] object-cover bg-fill" />
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-ink-primary truncate">{track.title}</div>
          <div className="text-[13px] text-ink-secondary truncate">{track.artist}</div>
        </div>
      </div>
      <MenuItem label="Play Next" onClick={run(() => a.playNext(track))} icon={<QueueIcon />} />
      <MenuItem label="Add to Queue" onClick={run(() => a.addToQueue(track))} icon={<QueueIcon />} />
      <MenuItem label="Add to Playlist…" onClick={() => { hapticLight("selection"); openPicker(track); }} icon={<PlusIcon />} />
      <MenuItem
        label={fav ? "Unfavourite" : "Favourite"}
        onClick={run(() => a.toggleFavourite(track))}
        icon={<HeartIcon fill={fav ? "currentColor" : "none"} stroke="currentColor" strokeWidth={fav ? 0 : 2} />}
      />
      <MenuItem label="Go to Artist" onClick={run(() => void a.goToArtist(track))} icon={<span aria-hidden>›</span>} />
      <MenuItem label="Go to Album" disabled={!track.albumId} onClick={run(() => a.goToAlbum(track))} icon={<span aria-hidden>›</span>} />
    </Sheet>
  );
}

function PlaylistPickerSheet() {
  const track = useSongMenu((s) => s.pickPlaylist);
  const close = useSongMenu((s) => s.close);
  const playlists = useLibrary((s) => s.playlists);
  const addToPlaylist = useLibrary((s) => s.addToPlaylist);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const [name, setName] = React.useState("");
  if (!track) return null;
  return (
    <Sheet onClose={close} label="Add to playlist">
      <div className="px-3 pt-2 pb-1 text-[15px] font-semibold text-ink-primary">Add to Playlist</div>
      <form
        className="flex gap-2 px-2 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const p = createPlaylist(name, PLAYLIST_COLORS[playlists.length % PLAYLIST_COLORS.length]);
          addToPlaylist(p.id, track);
          setName("");
          close();
          toast(`Added to ${p.name}`);
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New playlist name"
          className="flex-1 min-w-0 h-11 px-3 rounded-[14px] bg-fill text-ink-primary text-[15px] outline-none"
        />
        <button type="submit" className="h-11 px-4 rounded-[14px] bg-accent text-white font-semibold text-[15px] disabled:opacity-40" disabled={!name.trim()}>
          Create
        </button>
      </form>
      <div className="max-h-[45vh] overflow-y-auto">
        {playlists.length === 0 ? (
          <p className="px-4 py-4 text-[14px] text-ink-secondary">No playlists yet — name one above.</p>
        ) : (
          playlists.map((p) => {
            const has = p.songs.some((t) => t.id === track.id);
            return (
              <MenuItem
                key={p.id}
                label={`${p.name} · ${p.songs.length}`}
                onClick={() => {
                  if (!has) addToPlaylist(p.id, track);
                  hapticLight("selection");
                  close();
                  toast(has ? `Already in ${p.name}` : `Added to ${p.name}`);
                }}
                icon={has ? <CheckIcon /> : <PlusIcon />}
              />
            );
          })
        )}
      </div>
    </Sheet>
  );
}

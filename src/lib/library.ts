// Library: the user's own music, built from real saved data only.
//
// Source of truth (no MusicKit in this app; playback is the web <audio>):
//   - Favourites  = liked songs (useJamStore.liked, the player's heart)
//   - Playlists   = user playlists created here (localStorage)
//   - Downloads   = songs saved offline (lib/downloads)
// Library songs = Favourites + every playlist song + downloads, de-duplicated,
// newest first ("Recently Added"). Artists / Albums are grouped from those.
import React from "react";
import { create } from "zustand";
import type { Track } from "./types";
import { useJamStore } from "./store";
import { loadDownloads, downloadedTrack } from "./downloads";

export interface Playlist {
  id: string;
  name: string;
  /** Theme accent colour for the cover when it has no songs yet. */
  color: string;
  createdAt: number;
  updatedAt: number;
  songs: Track[];
}

export type LibraryCategory = "playlists" | "artists" | "albums" | "songs" | "favourites" | "recent";
export type SongSort = "recent" | "title" | "artist";

export interface LibraryPrefs {
  visible: Record<LibraryCategory, boolean>;
  sort: SongSort;
}

const PL_KEY = "drifie:playlists";
const PREFS_KEY = "drifie:libraryPrefs";

export const DEFAULT_PREFS: LibraryPrefs = {
  visible: { playlists: true, artists: true, albums: true, songs: true, favourites: true, recent: true },
  sort: "recent",
};

/** Premium cover colours for new playlists (same mood as the themes). */
export const PLAYLIST_COLORS = [
  "#5E6AD2", "#4C7DD9", "#2E9C93", "#4E9A6A", "#8C9550", "#A8475E",
  "#8E5BA6", "#A87A98", "#A8706C", "#B5733F", "#4F86A6", "#7F8796",
];

function loadPlaylists(): Playlist[] {
  try {
    const raw = localStorage.getItem(PL_KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((p) => p?.id && Array.isArray(p.songs)) : [];
  } catch {
    return [];
  }
}

function loadPrefs(): LibraryPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      return {
        visible: { ...DEFAULT_PREFS.visible, ...(v?.visible ?? {}) },
        sort: v?.sort === "title" || v?.sort === "artist" ? v.sort : "recent",
      };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_PREFS;
}

function savePlaylists(p: Playlist[]) {
  try {
    localStorage.setItem(PL_KEY, JSON.stringify(p));
  } catch {
    /* quota */
  }
}

interface LibraryState {
  playlists: Playlist[];
  prefs: LibraryPrefs;
  createPlaylist: (name: string, color: string) => Playlist;
  renamePlaylist: (id: string, name: string) => void;
  deletePlaylist: (id: string) => void;
  addToPlaylist: (id: string, track: Track) => void;
  removeFromPlaylist: (id: string, trackId: string) => void;
  movePlaylistSong: (id: string, from: number, to: number) => void;
  setVisible: (c: LibraryCategory, on: boolean) => void;
  setSort: (s: SongSort) => void;
}

export const useLibrary = create<LibraryState>((set, get) => {
  const update = (id: string, fn: (p: Playlist) => Playlist) => {
    const next = get().playlists.map((p) => (p.id === id ? { ...fn(p), updatedAt: Date.now() } : p));
    savePlaylists(next);
    set({ playlists: next });
  };
  return {
    playlists: loadPlaylists(),
    prefs: loadPrefs(),
    createPlaylist(name, color) {
      const p: Playlist = {
        id: `pl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || "New Playlist",
        color,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        songs: [],
      };
      const next = [p, ...get().playlists];
      savePlaylists(next);
      set({ playlists: next });
      return p;
    },
    renamePlaylist(id, name) {
      update(id, (p) => ({ ...p, name: name.trim() || p.name }));
    },
    deletePlaylist(id) {
      const next = get().playlists.filter((p) => p.id !== id);
      savePlaylists(next);
      set({ playlists: next });
    },
    addToPlaylist(id, track) {
      update(id, (p) =>
        p.songs.some((t) => t.id === track.id) ? p : { ...p, songs: [...p.songs, { ...track, addedAt: Date.now() }] },
      );
    },
    removeFromPlaylist(id, trackId) {
      update(id, (p) => ({ ...p, songs: p.songs.filter((t) => t.id !== trackId) }));
    },
    movePlaylistSong(id, from, to) {
      update(id, (p) => {
        const songs = [...p.songs];
        if (from < 0 || from >= songs.length || to < 0 || to >= songs.length) return p;
        const [m] = songs.splice(from, 1);
        songs.splice(to, 0, m);
        return { ...p, songs };
      });
    },
    setVisible(c, on) {
      const prefs = { ...get().prefs, visible: { ...get().prefs.visible, [c]: on } };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      } catch {
        /* ignore */
      }
      set({ prefs });
    },
    setSort(sort) {
      const prefs = { ...get().prefs, sort };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      } catch {
        /* ignore */
      }
      set({ prefs });
    },
  };
});

/** Every Library song (Favourites + playlists + downloads), newest first. */
export function useLibrarySongs(): Track[] {
  const liked = useJamStore((s) => s.liked);
  const playlists = useLibrary((s) => s.playlists);
  const dlVersion = useEventVersion("drifie:downloads");
  return memoSongs(liked, playlists, dlVersion);
}

/** Re-render when a window event fires (e.g. downloads changed). */
function useEventVersion(event: string): number {
  const [v, setV] = React.useState(0);
  React.useEffect(() => {
    const on = () => setV((x) => x + 1);
    window.addEventListener(event, on);
    return () => window.removeEventListener(event, on);
  }, [event]);
  return v;
}

let memoKey: unknown[] = [];
let memoVal: Track[] = [];
function memoSongs(liked: Track[], playlists: Playlist[], dl: number): Track[] {
  if (memoKey[0] === liked && memoKey[1] === playlists && memoKey[2] === dl) return memoVal;
  const byId = new Map<string, Track>();
  const add = (t: Track, at: number) => {
    if (!t?.id) return;
    const prev = byId.get(t.id);
    if (!prev || (prev.addedAt ?? 0) < at) byId.set(t.id, { ...t, addedAt: at });
  };
  liked.forEach((t, i) => add(t, t.addedAt ?? Date.now() - 1000 * (i + 1) - 10_000_000));
  for (const p of playlists) for (const t of p.songs) add(t, t.addedAt ?? p.createdAt);
  for (const m of loadDownloads()) {
    const t = downloadedTrack(m);
    add(t, m.downloadedAt ?? 0);
  }
  memoVal = [...byId.values()].sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
  memoKey = [liked, playlists, dl];
  return memoVal;
}

/** First listed artist ("Cheema Y, Gur Sidhu" -> "Cheema Y"). */
export function primaryArtist(artist: string): string {
  return (artist || "Unknown Artist").split(/,|&| feat\.| ft\.| x /i)[0].trim() || "Unknown Artist";
}

export interface ArtistGroup {
  name: string;
  thumbnail: string;
  songs: Track[];
}

export function groupArtists(songs: Track[]): ArtistGroup[] {
  const map = new Map<string, ArtistGroup>();
  for (const t of songs) {
    const name = primaryArtist(t.artist);
    const key = name.toLowerCase();
    const g = map.get(key) ?? { name, thumbnail: t.thumbnail, songs: [] };
    g.songs.push(t);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface AlbumGroup {
  key: string;
  name: string;
  artist: string;
  albumId?: string;
  thumbnail: string;
  songs: Track[];
}

export function groupAlbums(songs: Track[]): AlbumGroup[] {
  const map = new Map<string, AlbumGroup>();
  for (const t of songs) {
    // Songs saved before album info existed group as a single of their own.
    const name = t.album || t.title;
    const key = (t.albumId || `${name}|${primaryArtist(t.artist)}`).toLowerCase();
    const g = map.get(key) ?? {
      key,
      name,
      artist: primaryArtist(t.artist),
      albumId: t.albumId,
      thumbnail: t.thumbnail,
      songs: [],
    };
    g.songs.push(t);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function sortSongs(songs: Track[], sort: SongSort): Track[] {
  if (sort === "title") return [...songs].sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "artist") return [...songs].sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
  return songs;
}

/** Shuffled copy (Fisher-Yates). */
export function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

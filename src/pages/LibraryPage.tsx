// Library tab (Apple Music layout), real data only — see lib/library.ts for
// the sources (Favourites = liked songs, user playlists, downloads).
import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useJamStore } from "../lib/store";
import type { Track } from "../lib/types";
import {
  PLAYLIST_COLORS,
  groupAlbums,
  groupArtists,
  shuffled,
  sortSongs,
  useLibrary,
  useLibrarySongs,
  type LibraryCategory,
  type Playlist,
  type SongSort,
} from "../lib/library";
import { getJioSaavnPlaylistSongs } from "../lib/jiosaavn";
import { SongRow } from "../components/SongRow";
import { toast } from "../components/SongActions";
import { hapticLight } from "../lib/motion";
import { useModalDock } from "../lib/dock";
import { ChevronLeftIcon, ChevronRightIcon, HeartIcon, PlayIcon, PlusIcon, SearchIcon, ShuffleIcon, CheckIcon, TrashIcon, XIcon } from "../components/icons";
import { startExpand } from "../lib/expand";

// ---------------------------------------------------------------- icons

const Svg = ({ d, ...p }: { d: string } & React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d={d} />
  </svg>
);
const PlaylistsIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M3 6h11M3 11h11M3 16h7M17 18V5l4-1M17 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0" {...p} />;
const ArtistsIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M14.5 4.5a4 4 0 1 1 5 5l-9 9-4 1 1-4 9-9M13 6l5 5" {...p} />;
const AlbumsIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M6 3h12M5 6h14M5 9h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Z" {...p} />;
const SongsIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M9 18V5l10-2v3M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0" {...p} />;
const CreateIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M3 6h10M3 11h10M3 16h6M17 13v8M13 17h8" {...p} />;
const SlidersIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" {...p} />;
const GripIcon = (p: React.SVGProps<SVGSVGElement>) => <Svg d="M4 9h16M4 15h16" {...p} />;
const HeartLineIcon = (p: React.SVGProps<SVGSVGElement>) => (
  <Svg d="M12 20s-7-4.4-9.2-9C1.3 7.6 3.7 4.5 7 4.5c2 0 3.6 1.2 5 3 1.4-1.8 3-3 5-3 3.3 0 5.7 3.1 4.2 6.5C19 15.6 12 20 12 20Z" {...p} />
);

// ---------------------------------------------------------------- shared bits

function useNow() {
  const personalPlayList = useJamStore((s) => s.personalPlayList);
  return {
    play: (list: Track[], start = 0) => {
      if (list.length === 0) return;
      personalPlayList([...list.slice(start), ...list.slice(0, start)]);
    },
    shuffle: (list: Track[]) => {
      if (list.length > 0) personalPlayList(shuffled(list));
    },
  };
}

function PageHeader({ title, sub, right }: { title: string; sub?: string; back?: boolean; right?: React.ReactNode }) {
  const nav = useNavigate();
  return (
    // App top bar is hidden on these pages: the back button sits where the
    // Library title row is (Apple Music), the large title under it.
    <div className="-mt-[46px] mb-3">
      <div className="flex items-center justify-between h-11">
        <button
          type="button"
          onClick={() => nav(-1)}
          className="lg rounded-full w-11 h-11 flex items-center justify-center text-ink-primary text-[19px] press-opacity"
          aria-label="Back"
        >
          <ChevronLeftIcon />
        </button>
        {right ?? null}
      </div>
      <h2 className="mt-3 text-[34px] leading-[41px] font-bold tracking-[-0.4px] text-ink-primary truncate">{title}</h2>
      {sub && <p className="text-[14px] text-ink-secondary mt-0.5">{sub}</p>}
    </div>
  );
}

/** Top-right glass pill holding a page's actions. */
function ActionPill({ children }: { children: React.ReactNode }) {
  return <div className="lg rounded-full flex items-center h-11 px-0.5">{children}</div>;
}

/** Sort button (sliders) with a small glass menu. */
function SortButton<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-11 h-11 flex items-center justify-center text-ink-primary text-[20px] press-opacity" aria-label="Sort" aria-expanded={open}>
        <SlidersIcon />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close sort menu" className="fixed inset-0 z-[80] cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-12 z-[81] lg rounded-[18px] py-1.5 min-w-[200px] anim-sheet-up" role="menu">
            {options.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="menuitemradio"
                aria-checked={value === k}
                onClick={() => {
                  hapticLight("selection");
                  onChange(k);
                  setOpen(false);
                }}
                className="w-full h-11 px-4 flex items-center justify-between gap-6 text-[15px] text-ink-primary text-left"
              >
                <span>{label}</span>
                {value === k && <CheckIcon className="text-accent-text text-[15px]" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function PlayShuffle({ songs }: { songs: Track[] }) {
  const now = useNow();
  return (
    <div className="grid grid-cols-2 gap-3 my-4">
      <button type="button" disabled={songs.length === 0} onClick={() => now.play(songs)} className="h-12 rounded-[14px] bg-fill text-accent-text font-semibold text-[16px] flex items-center justify-center gap-2 press-opacity disabled:opacity-40">
        <PlayIcon className="text-[15px]" /> Play
      </button>
      <button type="button" disabled={songs.length === 0} onClick={() => now.shuffle(songs)} className="h-12 rounded-[14px] bg-fill text-accent-text font-semibold text-[16px] flex items-center justify-center gap-2 press-opacity disabled:opacity-40">
        <ShuffleIcon className="text-[16px]" /> Shuffle
      </button>
    </div>
  );
}

function Empty({ icon, msg }: { icon: React.ReactNode; title?: string; msg: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-3 text-ink-tertiary px-8" style={{ minHeight: "48vh" }}>
      <span className="text-[40px] leading-none">{icon}</span>
      <p className="text-[15px] leading-[20px] max-w-[280px]">{msg}</p>
    </div>
  );
}

function Cover({ songs, color, size = 56, radius = 8, mark }: { songs: Track[]; color: string; size?: number; radius?: number; mark?: "cover" | "hero" }) {
  const arts = songs.map((t) => t.thumbnail).filter(Boolean).slice(0, 4);
  const style = { width: size, height: size, borderRadius: radius };
  // Card expansion: the tile artwork flies to the page artwork.
  const m = mark === "cover" ? { "data-expand-cover": "" } : mark === "hero" ? { "data-expand-hero": "" } : {};
  if (arts.length >= 4) {
    return (
      <span {...m} className="grid grid-cols-2 overflow-hidden shrink-0 bg-fill" style={style}>
        {arts.map((a, i) => (
          <img key={i} src={a} alt="" loading="lazy" draggable={false} className="w-full h-full object-cover" />
        ))}
      </span>
    );
  }
  if (arts.length > 0) {
    return <img {...m} src={arts[0]} alt="" loading="lazy" draggable={false} className="object-cover shrink-0 bg-fill" style={style} />;
  }
  return (
    <span {...m} className="shrink-0 flex items-center justify-center text-white/90" style={{ ...style, background: `linear-gradient(135deg, ${color}, ${color}99)` }}>
      <SongsIcon width={size * 0.42} height={size * 0.42} />
    </span>
  );
}

function SheetFrame({ title, onClose, children, right }: { title: string; onClose: () => void; children: React.ReactNode; right?: React.ReactNode }) {
  useModalDock();
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center" role="dialog" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/45 anim-fade-in" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-surface rounded-t-[28px] anim-sheet-up flex flex-col" style={{ maxHeight: "88vh", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto mt-2 w-9 h-[5px] rounded-full bg-ink-tertiary/40" aria-hidden />
        <div className="flex items-center justify-between px-5 pt-2 pb-3">
          <button type="button" onClick={onClose} className="btn-circle w-9 h-9" aria-label="Close">
            <XIcon className="text-[15px]" />
          </button>
          <h3 className="text-[17px] font-semibold text-ink-primary">{title}</h3>
          <div className="min-w-9 flex justify-end">{right}</div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-6">{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Library home

const CATEGORY_ROWS: { key: LibraryCategory; label: string; to: string; icon: React.ReactNode }[] = [
  { key: "playlists", label: "Playlists", to: "/library/playlists", icon: <PlaylistsIcon /> },
  { key: "favourites", label: "Favourites", to: "/library/playlist/favourites", icon: <HeartLineIcon /> },
  { key: "artists", label: "Artists", to: "/library/artists", icon: <ArtistsIcon /> },
  { key: "albums", label: "Albums", to: "/library/albums", icon: <AlbumsIcon /> },
  { key: "songs", label: "Songs", to: "/library/songs", icon: <SongsIcon /> },
];

export default function LibraryPage() {
  const nav = useNavigate();
  const prefs = useLibrary((s) => s.prefs);
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  return (
    // The header bar is hidden on this page (AppShell): title + pill only,
    // placed where Apple Music puts them.
    <div className="-mt-[46px]">
      <div className="flex items-center justify-between">
        <h2 className="text-[34px] leading-[41px] font-bold tracking-[-0.4px] text-ink-primary">Library</h2>
        <div className="lg rounded-full flex items-center w-[96px] h-[44px]">
          <button type="button" onClick={() => setCreating(true)} className="flex-1 h-full flex items-center justify-center text-ink-primary text-[21px] press-opacity" aria-label="Create playlist">
            <CreateIcon />
          </button>
          <button type="button" onClick={() => setEditing(true)} className="flex-1 h-full flex items-center justify-center text-ink-primary text-[21px] press-opacity" aria-label="Edit library and sort">
            <SlidersIcon />
          </button>
        </div>
      </div>

      <div className="mt-[14px]">
        {CATEGORY_ROWS.filter((r) => prefs.visible[r.key]).map((r) => (
          <button key={r.key} type="button" onClick={() => nav(r.to)} className="song-row relative w-full flex items-center h-[52px] press text-left">
            <span className="w-[30px] flex justify-center text-ink-primary text-[23px] shrink-0">{r.icon}</span>
            <span className="flex-1 ml-[9px] text-[17px] leading-[22px] font-normal text-ink-primary">{r.label}</span>
            <ChevronRightIcon className="text-[13px] text-ink-tertiary" />
            <span className="list-sep" style={{ left: 39 }} aria-hidden="true" />
          </button>
        ))}
      </div>

      {creating && <CreatePlaylistFlow onClose={() => setCreating(false)} />}
      {editing && <EditLibrarySheet onClose={() => setEditing(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Songs

export function LibrarySongsPage() {
  const all = useLibrarySongs();
  const prefs = useLibrary((s) => s.prefs);
  const [sort, setSort] = React.useState<SongSort>(prefs.sort);
  const [q, setQ] = React.useState("");
  const personalPlayList = useJamStore((s) => s.personalPlayList);
  const list = React.useMemo(() => {
    const k = q.trim().toLowerCase();
    const filtered = k ? all.filter((t) => `${t.title} ${t.artist} ${t.album ?? ""}`.toLowerCase().includes(k)) : all;
    return sortSongs(filtered, sort);
  }, [all, q, sort]);
  return (
    <div>
      <PageHeader
        title="Songs"
        right={
          <ActionPill>
            <SortButton value={sort} onChange={setSort} options={[["recent", "Recently Added"], ["title", "Title"], ["artist", "Artist"]]} />
          </ActionPill>
        }
      />
      <div className="search-pill !mb-3">
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find in Songs" className="min-w-0" aria-label="Find in songs" />
        {q && (
          <button type="button" className="btn-icon !p-1 text-ink-secondary" onClick={() => setQ("")} aria-label="Clear">
            <XIcon className="text-sm" />
          </button>
        )}
      </div>
      <PlayShuffle songs={list} />
      {all.length === 0 ? (
        <Empty icon={<SongsIcon />} msg="Songs you add will appear here." />
      ) : list.length === 0 ? (
        <Empty icon={<SearchIcon />} msg={`No results for “${q.trim()}”.`} />
      ) : (
        <div className="lib-list">
          {list.map((t, i) => (
            <SongRow key={t.id} t={t} index={i} onPlay={() => personalPlayList([...list.slice(i), ...list.slice(0, i)])} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Artists

export function LibraryArtistsPage() {
  const nav = useNavigate();
  const [sort, setSort] = React.useState<"name" | "songs">("name");
  const grouped = groupArtists(useLibrarySongs());
  const artists = sort === "songs" ? [...grouped].sort((a, b) => b.songs.length - a.songs.length) : grouped;
  return (
    <div>
      <PageHeader
        title="Artists"
        right={
          <ActionPill>
            <SortButton value={sort} onChange={setSort} options={[["name", "Name"], ["songs", "Most Songs"]]} />
          </ActionPill>
        }
      />
      {artists.length === 0 ? (
        <Empty icon={<ArtistsIcon />} msg="Add artists' music and they will appear here." />
      ) : (
        artists.map((a) => (
          <button key={a.name} type="button" onClick={() => nav(`/library/artist/${encodeURIComponent(a.name)}`)} className="song-row relative w-full flex items-center gap-3 h-[64px] press text-left">
            <img src={a.thumbnail} alt="" loading="lazy" draggable={false} className="w-12 h-12 rounded-full object-cover bg-fill shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block row-title truncate">{a.name}</span>
              <span className="block row-sub">{a.songs.length} {a.songs.length === 1 ? "song" : "songs"}</span>
            </span>
            <ChevronRightIcon className="text-[14px] text-ink-tertiary" />
            <span className="list-sep" aria-hidden="true" />
          </button>
        ))
      )}
    </div>
  );
}

export function LibraryArtistPage() {
  const { name = "" } = useParams();
  const artist = decodeURIComponent(name);
  const group = groupArtists(useLibrarySongs()).find((a) => a.name.toLowerCase() === artist.toLowerCase());
  const songs = group?.songs ?? [];
  const now = useNow();
  return (
    <div>
      <PageHeader title={artist} />
      <PlayShuffle songs={songs} />
      {songs.length === 0 ? (
        <Empty icon={<ArtistsIcon />} msg="No songs by this artist in your Library." />
      ) : (
        songs.map((t, i) => <SongRow key={t.id} t={t} index={i} onPlay={() => now.play(songs, i)} />)
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Albums

export function LibraryAlbumsPage() {
  const nav = useNavigate();
  const [sort, setSort] = React.useState<"title" | "artist">("title");
  const grouped = groupAlbums(useLibrarySongs());
  const albums = sort === "artist" ? [...grouped].sort((a, b) => a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name)) : grouped;
  return (
    <div>
      <PageHeader
        title="Albums"
        right={
          <ActionPill>
            <SortButton value={sort} onChange={setSort} options={[["title", "Title"], ["artist", "Artist"]]} />
          </ActionPill>
        }
      />
      {albums.length === 0 ? (
        <Empty icon={<AlbumsIcon />} msg="Albums you add will appear here." />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-5">
          {albums.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => {
                startExpand(`album:${a.key}`);
                nav(`/library/album/${encodeURIComponent(a.key)}`);
              }}
              className="song-row text-left press-opacity"
            >
              <img data-expand-id={`album:${a.key}`} data-expand-cover="" src={a.thumbnail} alt="" loading="lazy" draggable={false} className="w-full aspect-square rounded-[10px] object-cover bg-fill" />
              <span className="block mt-2 text-[14px] font-semibold text-ink-primary truncate">{a.name}</span>
              <span className="block text-[13px] text-ink-secondary truncate">{a.artist}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function LibraryAlbumPage() {
  const { key = "" } = useParams();
  const nav = useNavigate();
  const album = groupAlbums(useLibrarySongs()).find((a) => a.key === decodeURIComponent(key));
  const songs = album?.songs ?? [];
  const now = useNow();
  return (
    <div>
      <PageHeader title={album?.name ?? "Album"} sub={album ? `${album.artist} · ${songs.length} in your Library` : undefined} />
      {album && <img data-expand-hero="" src={album.thumbnail} alt="" className="w-56 h-56 mx-auto rounded-[14px] object-cover bg-fill shadow-lg" />}
      <PlayShuffle songs={songs} />
      {album?.albumId && (
        <button type="button" onClick={() => nav(`/album/${album.albumId}`)} className="w-full text-center text-[15px] text-accent-text mb-2 press-opacity">
          Show full album
        </button>
      )}
      {songs.length === 0 ? (
        <Empty icon={<AlbumsIcon />} msg="No songs from this album in your Library." />
      ) : (
        songs.map((t, i) => <SongRow key={t.id} t={t} index={i} onPlay={() => now.play(songs, i)} />)
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Playlists

export function LibraryPlaylistsPage() {
  const nav = useNavigate();
  const allPlaylists = useLibrary((s) => s.playlists);
  const [sort, setSort] = React.useState<"recent" | "name">("recent");
  const playlists = sort === "name" ? [...allPlaylists].sort((a, b) => a.name.localeCompare(b.name)) : allPlaylists;
  const liked = useJamStore((s) => s.liked);
  const [creating, setCreating] = React.useState(false);
  const [menuFor, setMenuFor] = React.useState<Playlist | null>(null);
  const press = React.useRef<number | null>(null);
  const longPressed = React.useRef(false);
  return (
    <div>
      <PageHeader
        title="Playlists"
        right={
          <ActionPill>
            <button type="button" onClick={() => setCreating(true)} className="w-11 h-11 flex items-center justify-center text-ink-primary text-[20px] press-opacity" aria-label="New playlist">
              <PlusIcon />
            </button>
            <SortButton value={sort} onChange={setSort} options={[["recent", "Recently Added"], ["name", "Name"]]} />
          </ActionPill>
        }
      />
      <button
        type="button"
        data-expand-id="pl:favourites"
        onClick={() => {
          startExpand("pl:favourites");
          nav("/library/playlist/favourites");
        }}
        className="song-row relative w-full flex items-center gap-3 h-[72px] press text-left"
      >
        <span className="w-14 h-14 rounded-[8px] shrink-0 flex items-center justify-center text-white text-[24px]" style={{ background: "linear-gradient(135deg, #D9546B, #8E5BA6)" }}>
          <HeartIcon />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block row-title">Favourites</span>
          <span className="block row-sub">{liked.length} songs</span>
        </span>
        <ChevronRightIcon className="text-[14px] text-ink-tertiary" />
        <span className="list-sep" aria-hidden="true" />
      </button>
      {playlists.length === 0 ? (
        <Empty icon={<PlaylistsIcon />} msg="Playlists you create will appear here." />
      ) : (
        playlists.map((p) => (
          <button
            key={p.id}
            type="button"
            onPointerDown={() => {
              longPressed.current = false;
              press.current = window.setTimeout(() => {
                longPressed.current = true;
                hapticLight("medium");
                setMenuFor(p);
              }, 450);
            }}
            onPointerUp={() => press.current && window.clearTimeout(press.current)}
            onPointerLeave={() => press.current && window.clearTimeout(press.current)}
            onPointerCancel={() => press.current && window.clearTimeout(press.current)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (longPressed.current) return;
              startExpand(`pl:${p.id}`);
              nav(`/library/playlist/${p.id}`);
            }}
            data-expand-id={`pl:${p.id}`}
            className="song-row relative w-full flex items-center gap-3 h-[72px] press text-left"
          >
            <Cover songs={p.songs} color={p.color} mark="cover" />
            <span className="flex-1 min-w-0">
              <span className="block row-title truncate">{p.name}</span>
              <span className="block row-sub">{p.songs.length} {p.songs.length === 1 ? "song" : "songs"}</span>
            </span>
            <ChevronRightIcon className="text-[14px] text-ink-tertiary" />
            <span className="list-sep" aria-hidden="true" />
          </button>
        ))
      )}
      {creating && <CreatePlaylistFlow onClose={() => setCreating(false)} />}
      {menuFor && <PlaylistMenu playlist={menuFor} onClose={() => setMenuFor(null)} />}
    </div>
  );
}

function PlaylistMenu({ playlist, onClose }: { playlist: Playlist; onClose: () => void }) {
  const rename = useLibrary((s) => s.renamePlaylist);
  const del = useLibrary((s) => s.deletePlaylist);
  const [mode, setMode] = React.useState<"menu" | "rename" | "delete" | "add">("menu");
  const [name, setName] = React.useState(playlist.name);
  if (mode === "add") return <AddSongsSheet playlistId={playlist.id} onClose={onClose} />;
  return (
    <SheetFrame title={playlist.name} onClose={onClose}>
      {mode === "menu" && (
        <div className="flex flex-col gap-1">
          {[
            ["Rename", () => setMode("rename")],
            ["Add Songs", () => setMode("add")],
            ["Delete Playlist", () => setMode("delete")],
          ].map(([label, fn]) => (
            <button key={label as string} type="button" onClick={fn as () => void} className={`h-12 rounded-[14px] bg-fill text-[16px] font-medium ${label === "Delete Playlist" ? "text-[#E5484D]" : "text-ink-primary"}`}>
              {label as string}
            </button>
          ))}
        </div>
      )}
      {mode === "rename" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            rename(playlist.id, name);
            toast("Playlist renamed");
            onClose();
          }}
          className="flex flex-col gap-3"
        >
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-12 px-4 rounded-[14px] bg-fill text-ink-primary text-[16px] outline-none" aria-label="Playlist name" />
          <button type="submit" disabled={!name.trim()} className="h-12 rounded-[14px] bg-accent text-white font-semibold disabled:opacity-40">Save</button>
        </form>
      )}
      {mode === "delete" && (
        <div className="flex flex-col gap-3">
          <p className="text-[15px] text-ink-secondary text-center">Delete “{playlist.name}”? Its songs stay in your Library if they are favourites or in other playlists.</p>
          <button
            type="button"
            onClick={() => {
              del(playlist.id);
              toast("Playlist deleted");
              onClose();
            }}
            className="h-12 rounded-[14px] bg-[#E5484D] text-white font-semibold"
          >
            Delete
          </button>
          <button type="button" onClick={() => setMode("menu")} className="h-12 rounded-[14px] bg-fill text-ink-primary font-medium">Cancel</button>
        </div>
      )}
    </SheetFrame>
  );
}

/** Library playlist page; id "favourites" = liked songs (updates live). */
export function LibraryPlaylistPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const fav = id === "favourites";
  const liked = useJamStore((s) => s.liked);
  const toggleLike = useJamStore((s) => s.toggleLike);
  const playlist = useLibrary((s) => s.playlists.find((p) => p.id === id));
  const removeFrom = useLibrary((s) => s.removeFromPlaylist);
  const move = useLibrary((s) => s.movePlaylistSong);
  const [editing, setEditing] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const now = useNow();
  const songs = fav ? liked : playlist?.songs ?? [];
  const name = fav ? "Favourites" : playlist?.name ?? "Playlist";

  if (!fav && !playlist) {
    return (
      <div>
        <PageHeader title="Playlist" />
        <Empty icon={<PlaylistsIcon />} msg="This playlist no longer exists." />
      </div>
    );
  }
  const removeAction = {
    label: fav ? "Unfavourite" : "Remove",
    color: "#C9424F",
    icon: <TrashIcon className="text-[19px]" />,
    run: (t: Track) => {
      if (fav) toggleLike(t);
      else removeFrom(id, t.id);
      toast(fav ? "Removed from Favourites" : "Removed from playlist");
    },
  };
  return (
    <div>
      <PageHeader
        title={name}
        sub={`${songs.length} ${songs.length === 1 ? "song" : "songs"}`}
        right={
          !fav && (
            <ActionPill>
              <button type="button" onClick={() => setAdding(true)} className="w-11 h-11 flex items-center justify-center text-ink-primary text-[18px] press-opacity" aria-label="Add songs">
                <PlusIcon />
              </button>
              <button type="button" onClick={() => setEditing((v) => !v)} className={`h-11 px-3.5 text-[15px] font-semibold ${editing ? "text-accent-text" : "text-ink-primary"}`}>
                {editing ? "Done" : "Edit"}
              </button>
            </ActionPill>
          )
        }
      />
      <div className="flex justify-center my-2">
        <Cover songs={songs} color={fav ? "#D9546B" : playlist!.color} size={200} radius={16} mark="hero" />
      </div>
      <PlayShuffle songs={songs} />
      {songs.length === 0 ? (
        <Empty
          icon={fav ? <HeartIcon /> : <SongsIcon />}
          msg={fav ? "Songs you favourite will appear here." : "Songs you add to this playlist will appear here."}
        />
      ) : editing && !fav ? (
        <ReorderList songs={songs} onMove={(from, to) => move(id, from, to)} onRemove={(t) => removeFrom(id, t.id)} />
      ) : (
        songs.map((t, i) => <SongRow key={t.id} t={t} index={i} onPlay={() => now.play(songs, i)} leftAction={removeAction} />)
      )}
      {adding && playlist && <AddSongsSheet playlistId={playlist.id} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Edit mode: drag the grip to reorder, minus to remove. */
function ReorderList({ songs, onMove, onRemove }: { songs: Track[]; onMove: (from: number, to: number) => void; onRemove: (t: Track) => void }) {
  const ROW = 64;
  const [drag, setDrag] = React.useState<{ from: number; dy: number } | null>(null);
  const start = React.useRef(0);
  const target = drag ? Math.max(0, Math.min(songs.length - 1, drag.from + Math.round(drag.dy / ROW))) : -1;
  return (
    <div className="relative">
      {songs.map((t, i) => {
        let shift = 0;
        if (drag && i !== drag.from) {
          if (drag.from < target && i > drag.from && i <= target) shift = -ROW;
          if (drag.from > target && i < drag.from && i >= target) shift = ROW;
        }
        const active = drag?.from === i;
        return (
          <div
            key={t.id}
            className={`song-row relative flex items-center gap-3 bg-canvas ${active ? "z-10 shadow-xl rounded-[12px]" : "transition-transform duration-200"}`}
            style={{ height: ROW, transform: `translateY(${active ? drag!.dy : shift}px)` }}
          >
            <button type="button" onClick={() => onRemove(t)} className="w-7 h-7 rounded-full bg-[#E5484D] text-white flex items-center justify-center shrink-0" aria-label={`Remove ${t.title}`}>
              <span className="block w-3 h-[2px] bg-white rounded" />
            </button>
            <img src={t.thumbnail} alt="" draggable={false} className="w-10 h-10 rounded-[6px] object-cover bg-fill shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block row-title truncate">{t.title}</span>
              <span className="block row-sub truncate">{t.artist}</span>
            </span>
            <span
              className="w-10 h-10 flex items-center justify-center text-ink-tertiary text-[20px] cursor-grab"
              style={{ touchAction: "none" }}
              aria-label={`Drag to reorder ${t.title}`}
              onPointerDown={(e) => {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                start.current = e.clientY;
                hapticLight("selection");
                setDrag({ from: i, dy: 0 });
              }}
              onPointerMove={(e) => drag && drag.from === i && setDrag({ from: i, dy: e.clientY - start.current })}
              onPointerUp={() => {
                if (drag && target !== drag.from) onMove(drag.from, target);
                setDrag(null);
              }}
              onPointerCancel={() => setDrag(null)}
            >
              <GripIcon />
            </span>
            <span className="list-sep" aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Create / add / edit sheets

function CreatePlaylistFlow({ onClose }: { onClose: () => void }) {
  const create = useLibrary((s) => s.createPlaylist);
  const count = useLibrary((s) => s.playlists.length);
  const [name, setName] = React.useState("");
  const [color, setColor] = React.useState(PLAYLIST_COLORS[count % PLAYLIST_COLORS.length]);
  const [createdId, setCreatedId] = React.useState<string | null>(null);
  if (createdId) return <AddSongsSheet playlistId={createdId} onClose={onClose} />;
  const submit = () => {
    if (!name.trim()) return;
    const p = create(name, color);
    hapticLight("medium");
    toast(`Created ${p.name}`);
    setCreatedId(p.id);
  };
  return (
    <SheetFrame
      title="New Playlist"
      onClose={onClose}
      right={
        <button type="button" onClick={submit} disabled={!name.trim()} className="text-accent-text font-semibold text-[16px] disabled:opacity-40">
          Create
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-5"
      >
        <div className="flex justify-center">
          <span className="w-32 h-32 rounded-[18px] flex items-center justify-center text-white/90 shadow-lg" style={{ background: `linear-gradient(135deg, ${color}, ${color}99)` }}>
            <SongsIcon width={48} height={48} />
          </span>
        </div>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Playlist name" className="h-12 px-4 rounded-[14px] bg-fill text-ink-primary text-[17px] text-center outline-none" aria-label="Playlist name" />
        <div className="grid grid-cols-6 gap-3 justify-items-center" role="radiogroup" aria-label="Cover colour">
          {PLAYLIST_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === color}
              aria-label={`Colour ${c}`}
              onClick={() => setColor(c)}
              className={`w-9 h-9 rounded-full ring-offset-2 ring-offset-surface ${c === color ? "ring-2 ring-accent" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
        <p className="text-center text-[13px] text-ink-secondary">After creating, you can add songs straight away.</p>
      </form>
    </SheetFrame>
  );
}

/** Search the catalogue (and the Library) and tap to add; checkmark when added. */
function AddSongsSheet({ playlistId, onClose }: { playlistId: string; onClose: () => void }) {
  const playlist = useLibrary((s) => s.playlists.find((p) => p.id === playlistId));
  const add = useLibrary((s) => s.addToPlaylist);
  const remove = useLibrary((s) => s.removeFromPlaylist);
  const search = useJamStore((s) => s.search);
  const results = useJamStore((s) => s.searchResults);
  const libSongs = useLibrarySongs();
  const [q, setQ] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => {
    const term = q.trim();
    if (!term) return;
    setLoading(true);
    const t = window.setTimeout(async () => {
      try {
        await search(term, { record: false });
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [q, search]);
  const list = q.trim() ? results : libSongs;
  const inList = new Set((playlist?.songs ?? []).map((t) => t.id));
  return (
    <SheetFrame
      title={`Add to ${playlist?.name ?? "Playlist"}`}
      onClose={onClose}
      right={
        <button type="button" onClick={onClose} className="text-accent-text font-semibold text-[16px]">
          Done
        </button>
      }
    >
      <div className="search-pill !mb-3 sticky top-0 z-10">
        <SearchIcon className="text-ink-tertiary text-base shrink-0" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search songs to add" className="min-w-0" aria-label="Search songs to add" />
        {loading && <span className="inline-block w-4 h-4 rounded-full border-2 border-ink-secondary border-t-transparent animate-spin shrink-0" />}
      </div>
      {!q.trim() && <p className="section-caption !pt-0">From your Library</p>}
      {list.length === 0 ? (
        <p className="text-center text-ink-secondary text-[14px] py-8">{q.trim() ? (loading ? "Searching…" : "No results") : "Search above to find songs."}</p>
      ) : (
        list.map((t) => {
          const added = inList.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                hapticLight("selection");
                if (added) remove(playlistId, t.id);
                else add(playlistId, t);
              }}
              className="song-row relative w-full flex items-center gap-3 h-[60px] text-left press"
            >
              <img src={t.thumbnail} alt="" loading="lazy" draggable={false} className="w-11 h-11 rounded-[6px] object-cover bg-fill shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block row-title truncate">{t.title}</span>
                <span className="block row-sub truncate">{t.artist}</span>
              </span>
              <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${added ? "bg-accent text-white" : "bg-fill text-ink-secondary"}`}>
                {added ? <CheckIcon className="text-[14px]" /> : <PlusIcon className="text-[14px]" />}
              </span>
              <span className="list-sep" aria-hidden="true" />
            </button>
          );
        })
      )}
    </SheetFrame>
  );
}

function EditLibrarySheet({ onClose }: { onClose: () => void }) {
  const prefs = useLibrary((s) => s.prefs);
  const setVisible = useLibrary((s) => s.setVisible);
  const setSort = useLibrary((s) => s.setSort);
  const rows: [LibraryCategory, string][] = [
    ["playlists", "Playlists"],
    ["favourites", "Favourites"],
    ["artists", "Artists"],
    ["albums", "Albums"],
    ["songs", "Songs"],
  ];
  return (
    <SheetFrame title="Edit Library" onClose={onClose}>
      <p className="section-caption !pt-0">Show in Library</p>
      <div className="bg-fill rounded-[16px] px-4">
        {rows.map(([k, label]) => (
          <label key={k} className="relative flex items-center justify-between h-12 text-[16px] text-ink-primary">
            {label}
            <input
              type="checkbox"
              className="ios-switch"
              checked={prefs.visible[k]}
              onChange={(e) => {
                hapticLight("selection");
                setVisible(k, e.target.checked);
              }}
              aria-label={`Show ${label}`}
            />
          </label>
        ))}
      </div>
      <p className="section-caption mt-5">Default sort for Songs</p>
      <div className="seg-pill flex w-full" role="tablist" aria-label="Default sort">
        {([["recent", "Recently Added"], ["title", "Title"], ["artist", "Artist"]] as [SongSort, string][]).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={prefs.sort === k} data-on={prefs.sort === k} className="seg-item flex-1" onClick={() => setSort(k)}>
            {label}
          </button>
        ))}
      </div>
    </SheetFrame>
  );
}

// ---------------------------------------------------------------- JioSaavn playlist (from search)

export function SaavnPlaylistPage() {
  const { id = "" } = useParams();
  const loc = useLocation() as { state?: { title?: string } };
  const [songs, setSongs] = React.useState<Track[] | null>(null);
  const now = useNow();
  React.useEffect(() => {
    let alive = true;
    setSongs(null);
    getJioSaavnPlaylistSongs(id)
      .then((t) => alive && setSongs(t))
      .catch(() => alive && setSongs([]));
    return () => {
      alive = false;
    };
  }, [id]);
  return (
    <div>
      <PageHeader title={loc.state?.title ?? "Playlist"} sub={songs ? `${songs.length} songs` : "Loading…"} />
      <PlayShuffle songs={songs ?? []} />
      {songs === null ? (
        Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-[64px] my-0.5 rounded-[10px] bg-fill animate-pulse" />)
      ) : songs.length === 0 ? (
        <Empty icon={<PlaylistsIcon />} msg="Couldn't load this playlist. Check your connection." />
      ) : (
        songs.map((t, i) => <SongRow key={t.id} t={t} index={i} onPlay={() => now.play(songs, i)} />)
      )}
    </div>
  );
}

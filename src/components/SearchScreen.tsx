// The ONE search screen (Search tab + Home search bar).
//
// Full-screen layer: field (auto-focused) + Cancel, drifie | Library switch,
// Recently Searched (dedupe, max 10, x per item, Clear), live results while
// typing (300 ms debounce, small spinner) grouped as Top Result, Songs,
// Artists, Albums, Playlists. A term is saved to Recently Searched ONLY on
// the keyboard Search/Return key or when a result is tapped.
//
// Opened as an overlay, so the page underneath (Home / Search) keeps its
// state and scroll position; Cancel simply removes the layer.
import React from "react";
import { create } from "zustand";
import { useNavigate } from "react-router-dom";
import { useJamStore } from "../lib/store";
import type { Track } from "../lib/types";
import { useDock } from "../lib/dock";
import { useLibrary, useLibrarySongs } from "../lib/library";
import { LOCAL_TRACKS } from "../lib/localTracks";
import { SearchIcon, XIcon } from "./icons";
import { SongRow } from "./SongRow";
import { useSongMenu } from "./SongActions";

type Scope = "drifie" | "library";

/** Search session: survives navigating to a result and back. */
interface SearchSession {
  open: boolean;
  origin: "home" | "search";
  q: string;
  scope: Scope;
  openFrom: (origin: "home" | "search", q?: string) => void;
  close: () => void;
  setQ: (q: string) => void;
  setScope: (s: Scope) => void;
}

export const useSearchSession = create<SearchSession>((set) => ({
  open: false,
  origin: "search",
  q: "",
  scope: "drifie",
  openFrom: (origin, q = "") => set({ open: true, origin, q, scope: "drifie" }),
  close: () => set({ open: false, q: "", scope: "drifie" }),
  setQ: (q) => set({ q }),
  setScope: (scope) => set({ scope }),
}));

/** Renders the search screen when it was opened from this page. */
export function SearchScreenHost({ origin }: { origin: "home" | "search" }) {
  const open = useSearchSession((s) => s.open && s.origin === origin);
  return open ? <SearchScreen /> : null;
}

export default function SearchScreen() {
  const onClose = useSearchSession((s) => s.close);
  const nav = useNavigate();
  const search = useJamStore((s) => s.search);
  const recordSearch = useJamStore((s) => s.recordSearch);
  const removeSearchedTerm = useJamStore((s) => s.removeSearchedTerm);
  const clearSearchedTerms = useJamStore((s) => s.clearSearchedTerms);
  const searchedTerms = useJamStore((s) => s.searchedTerms);
  const songs = useJamStore((s) => s.searchResults);
  const artists = useJamStore((s) => s.searchArtists);
  const albums = useJamStore((s) => s.searchAlbums);
  const playlists = useJamStore((s) => s.searchPlaylists);
  const personalAdd = useJamStore((s) => s.personalAdd);
  const history = useJamStore((s) => s.history);
  const libSongs = useLibrarySongs();
  const userPlaylists = useLibrary((s) => s.playlists);

  const q = useSearchSession((s) => s.q);
  const setQ = useSearchSession((s) => s.setQ);
  const scope = useSearchSession((s) => s.scope);
  const setScope = useSearchSession((s) => s.setScope);
  const [loading, setLoading] = React.useState(false);
  // Results already in the store for this text (e.g. coming back from an
  // artist page) count as fresh, so they show at once without a spinner.
  const [searchedFor, setSearchedFor] = React.useState(() => q.trim());
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const term = q.trim();

  // Dock away while searching (keyboard space), back on close.
  React.useEffect(() => {
    useDock.getState().setHidden(true);
    useDock.getState().setMin(false);
    return () => useDock.getState().setHidden(false);
  }, []);

  // Auto-focus so the keyboard opens immediately.
  React.useEffect(() => {
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, []);

  // Escape / Android back closes.
  React.useEffect(() => {
    // Escape closes search only when no song menu / sheet is open on top.
    const onKey = (e: KeyboardEvent) => {
      const m = useSongMenu.getState();
      if (e.key === "Escape" && !m.track && !m.pickPlaylist) onClose();
    };
    const onBack = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("drifie:native-back", onBack);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("drifie:native-back", onBack);
    };
  }, [onClose]);

  // Live results (drifie scope), debounced; never saved to history.
  React.useEffect(() => {
    if (scope !== "drifie" || !term) return;
    setLoading(true);
    const t = window.setTimeout(async () => {
      try {
        await search(term, { record: false });
        setSearchedFor(term);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [term, scope, search]);

  const save = () => {
    if (term) recordSearch(term);
  };
  const play = (t: Track) => {
    save();
    personalAdd(t, true);
  };

  // Library scope: only my saved / liked / playlist songs (+ played history).
  const libraryMatches = React.useMemo(() => {
    const k = term.toLowerCase();
    if (!k) return [] as Track[];
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const t of [...libSongs, ...history.map((h) => h.track), ...LOCAL_TRACKS]) {
      if (!t || seen.has(t.id)) continue;
      seen.add(t.id);
      if (`${t.title} ${t.artist} ${t.album ?? ""}`.toLowerCase().includes(k)) out.push(t);
    }
    return out;
  }, [term, libSongs, history]);
  const libraryPlaylists = React.useMemo(() => {
    const k = term.toLowerCase();
    return k ? userPlaylists.filter((p) => p.name.toLowerCase().includes(k)) : [];
  }, [term, userPlaylists]);

  const recent = [...searchedTerms].sort((a, b) => b.lastAt - a.lastAt).slice(0, 10);
  const fresh = searchedFor === term; // results belong to the current text
  const topArtist =
    fresh && artists[0] && artists[0].name.toLowerCase().includes(term.toLowerCase()) ? artists[0] : null;
  const topSong = !topArtist && fresh ? songs[0] : null;
  const hasAny = songs.length + artists.length + albums.length + playlists.length > 0;

  return (
    <div className="fixed inset-0 z-[60] bg-canvas flex flex-col anim-fade-in" role="dialog" aria-label="Search">
      {/* Field + Cancel */}
      <div className="px-4 flex items-center gap-2" style={{ paddingTop: "calc(env(safe-area-inset-top) + 10px)" }}>
        <form
          className="search-pill !mb-0 flex-1 !h-11 !max-w-none"
          onSubmit={(e) => {
            e.preventDefault();
            save();
            inputRef.current?.blur();
          }}
        >
          <SearchIcon className="text-ink-tertiary text-base shrink-0" />
          <input
            ref={inputRef}
            placeholder="Songs, artists, playlists"
            value={q}
            enterKeyHint="search"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(e) => setQ(e.target.value)}
            className="min-w-0"
            aria-label="Search"
          />
          {loading && (
            <span
              className="inline-block w-4 h-4 rounded-full border-2 border-ink-secondary border-t-transparent animate-spin shrink-0"
              aria-label="Searching"
            />
          )}
          {q && !loading && (
            <button
              type="button"
              className="btn-icon !p-1 text-ink-secondary shrink-0"
              onClick={() => {
                setQ("");
                inputRef.current?.focus();
              }}
              aria-label="Clear search text"
            >
              <XIcon className="text-sm" />
            </button>
          )}
        </form>
        <button type="button" onClick={onClose} className="text-[16px] font-medium text-accent-text px-1 h-11 shrink-0">
          Cancel
        </button>
      </div>

      {/* drifie | Library */}
      <div className="px-4 mt-3">
        <div className="seg-pill lg flex w-full" role="tablist" aria-label="Search scope">
          {(["drifie", "library"] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              role="tab"
              aria-selected={scope === sc}
              data-on={scope === sc}
              onClick={() => setScope(sc)}
              className="seg-item flex-1"
            >
              {sc === "drifie" ? "drifie" : "Library"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-5 mt-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 40px)" }}>
        {!term ? (
          recent.length === 0 ? (
            <Empty title="No Recent Searches" msg="Your recent searches will appear here." />
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h3 className="section-caption !pt-0">Recently Searched</h3>
                <button type="button" onClick={clearSearchedTerms} className="text-[14px] font-medium text-accent-text pb-2">
                  Clear
                </button>
              </div>
              {recent.map((r) => (
                <div key={r.query} className="relative flex items-center">
                  <button
                    type="button"
                    onClick={() => setQ(r.query)}
                    className="flex-1 min-w-0 flex items-center gap-3 min-h-[52px] py-3 pr-2 press text-left"
                  >
                    <SearchIcon className="text-ink-tertiary text-[18px] shrink-0" />
                    <span className="row-title truncate">{r.query}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove "${r.query}" from recent searches`}
                    onClick={() => removeSearchedTerm(r.query)}
                    className="btn-icon w-9 h-9 shrink-0 text-ink-tertiary"
                  >
                    <XIcon className="text-[15px]" />
                  </button>
                  <span className="list-sep" aria-hidden="true" />
                </div>
              ))}
            </>
          )
        ) : scope === "library" ? (
          libraryMatches.length === 0 && libraryPlaylists.length === 0 ? (
            <Empty title={`No results for “${term}”`} msg="Nothing in your Library matches. Try drifie to search the whole catalogue." />
          ) : (
            <>
              {libraryPlaylists.length > 0 && (
                <Group title="Playlists">
                  {libraryPlaylists.map((p) => (
                    <ResultRow
                      key={p.id}
                      img={p.songs[0]?.thumbnail}
                      color={p.color}
                      title={p.name}
                      sub={`Playlist · ${p.songs.length} songs`}
                      onClick={() => {
                        save();
                        nav(`/library/playlist/${p.id}`);
                      }}
                    />
                  ))}
                </Group>
              )}
              {libraryMatches.length > 0 && (
                <Group title="Songs">
                  {libraryMatches.map((t, i) => (
                    <SongRow key={t.id} t={t} index={i} onPlay={play} showMenuButton />
                  ))}
                </Group>
              )}
            </>
          )
        ) : !fresh && loading ? (
          <p className="py-10 text-center text-ink-secondary text-[15px]">Searching&hellip;</p>
        ) : fresh && !hasAny ? (
          <Empty title={`No results for “${term}”`} msg="Check the spelling or try different words." />
        ) : (
          <>
            {(topArtist || topSong) && (
              <Group title="Top Result">
                {topArtist ? (
                  <ResultRow
                    round
                    big
                    img={topArtist.thumbnail}
                    title={topArtist.name}
                    sub="Artist"
                    onClick={() => {
                      save();
                      nav(`/artist/${topArtist.id}`);
                    }}
                  />
                ) : topSong ? (
                  <ResultRow big img={topSong.thumbnail} title={topSong.title} sub={`Song · ${topSong.artist}`} onClick={() => play(topSong)} />
                ) : null}
              </Group>
            )}
            {songs.length > 0 && (
              <Group title="Songs">
                {songs.slice(0, 12).map((t, i) => (
                  <SongRow key={t.id} t={t} index={i} onPlay={play} showMenuButton />
                ))}
              </Group>
            )}
            {artists.length > 0 && (
              <Group title="Artists">
                {artists.slice(0, 8).map((a) => (
                  <ResultRow
                    key={a.id}
                    round
                    img={a.thumbnail}
                    title={a.name}
                    sub="Artist"
                    onClick={() => {
                      save();
                      nav(`/artist/${a.id}`);
                    }}
                  />
                ))}
              </Group>
            )}
            {albums.length > 0 && (
              <Group title="Albums">
                {albums.slice(0, 8).map((a) => (
                  <ResultRow
                    key={a.id}
                    img={a.thumbnail}
                    title={a.name}
                    sub={`Album · ${a.artist}${a.year ? ` · ${a.year}` : ""}`}
                    onClick={() => {
                      save();
                      nav(`/album/${a.id}`);
                    }}
                  />
                ))}
              </Group>
            )}
            {playlists.length > 0 && (
              <Group title="Playlists">
                {playlists.slice(0, 8).map((p) => (
                  <ResultRow
                    key={p.id}
                    img={p.thumbnail}
                    title={p.title}
                    sub={`Playlist${p.songCount ? ` · ${p.songCount} songs` : ""}`}
                    onClick={() => {
                      save();
                      nav(`/playlist/${p.id}`, { state: { title: p.title } });
                    }}
                  />
                ))}
              </Group>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="title-22 mb-1">{title}</h3>
      <div>{children}</div>
    </section>
  );
}

function ResultRow({
  img,
  color,
  title,
  sub,
  onClick,
  round = false,
  big = false,
}: {
  img?: string;
  color?: string;
  title: string;
  sub: string;
  onClick: () => void;
  round?: boolean;
  big?: boolean;
}) {
  const size = big ? "w-16 h-16" : "w-12 h-12";
  return (
    <button type="button" onClick={onClick} className="song-row relative w-full flex items-center gap-3 min-h-[64px] py-2 press text-left">
      {img ? (
        <img
          src={img}
          alt=""
          loading="lazy"
          draggable={false}
          className={`${size} shrink-0 object-cover bg-fill ${round ? "rounded-full" : "rounded-[8px]"}`}
        />
      ) : (
        <span className={`${size} shrink-0 rounded-[8px]`} style={{ background: color ?? "rgb(var(--fill))" }} />
      )}
      <span className="min-w-0 flex-1">
        <span className={`block row-title truncate ${big ? "!text-[18px]" : ""}`}>{title}</span>
        <span className="block row-sub truncate">{sub}</span>
      </span>
      <span className="text-ink-tertiary text-[16px] shrink-0" aria-hidden>
        ›
      </span>
      <span className="list-sep" aria-hidden="true" />
    </button>
  );
}

function Empty({ title, msg }: { title: string; msg: string }) {
  return (
    <div className="empty-wrap" style={{ paddingTop: "12vh" }}>
      <div className="empty-icon">
        <SearchIcon className="text-[26px]" />
      </div>
      <p className="empty-title">{title}</p>
      <p className="empty-msg">{msg}</p>
    </div>
  );
}

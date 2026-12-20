import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArtCard } from "../components/Cards";
import { Icon } from "../components/Icons";
import { TrackRow } from "../components/TrackRow";
import { EmptyState, PageHeader, SectionHeader, SkeletonRows } from "../components/ui";
import { searchEverything, type SearchProgress } from "../core/api";
import type { Track } from "../core/types";
import { useMusicStore } from "../store/music";
import { playOrQueue } from "../store/playback";

type Tab = "top" | "songs" | "artists" | "albums" | "playlists" | "lossless";

const IDEAS = ["Arijit Singh", "AP Dhillon", "Anuv Jain", "Prateek Kuhad", "Diljit Dosanjh", "Lofi", "Shreya Ghoshal", "Kishore Kumar"];

export function SearchPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initial = params.get("q") ?? "";
  const [input, setInput] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<SearchProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("top");
  const runId = useRef(0);
  const searches = useMusicStore((s) => s.searches);
  const removeSearch = useMusicStore((s) => s.removeSearch);
  const clearSearches = useMusicStore((s) => s.clearSearches);

  const run = useCallback((raw: string) => {
    const q = raw.trim();
    setQuery(q);
    setTab("top");
    if (!q) {
      setResult(null);
      setLoading(false);
      return;
    }
    const id = ++runId.current;
    setLoading(true);
    setResult({ tracks: [], artists: [], albums: [], playlists: [], lossless: [], pending: 3 });
    useMusicStore.getState().addSearch(q);
    searchEverything(q, (progress) => {
      if (runId.current === id) setResult(progress);
    })
      .then((final) => {
        if (runId.current !== id) return;
        setResult(final);
        setLoading(false);
      })
      .catch(() => {
        if (runId.current === id) setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (initial && initial.trim()) {
      setInput(initial);
      run(initial);
    }
    // only react to the URL query on first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (value?: string) => {
    const raw = (value ?? input).trim();
    if (!raw) return;
    setInput(raw);
    run(raw);
  };

  const clear = () => {
    runId.current += 1;
    setInput("");
    setQuery("");
    setResult(null);
    setLoading(false);
  };

  const songs = result?.tracks ?? [];
  const lossless = result?.lossless ?? [];
  const artists = result?.artists ?? [];
  const albums = result?.albums ?? [];
  const playlists = result?.playlists ?? [];
  const total = songs.length + lossless.length + artists.length + albums.length + playlists.length;

  const tabs = useMemo(
    () => [
      { id: "top" as Tab, label: "All" },
      { id: "songs" as Tab, label: "Songs", count: songs.length },
      { id: "artists" as Tab, label: "Artists", count: artists.length },
      { id: "albums" as Tab, label: "Albums", count: albums.length },
      { id: "playlists" as Tab, label: "Playlists", count: playlists.length },
      { id: "lossless" as Tab, label: "Lossless", count: lossless.length },
    ],
    [songs.length, artists.length, albums.length, playlists.length, lossless.length],
  );

  const playSong = (list: Track[], index: number, label: string) => playOrQueue(list, index, { label });

  const songList = (list: Track[], label: string) => (
    <div className="track-list">
      {list.map((t, i) => (
        <TrackRow key={t.source + t.id} track={t} active={false} onPlay={() => playSong(list, i, label)} showSource />
      ))}
    </div>
  );

  const artistGrid = (list: typeof artists) => (
    <div className="art-grid art-grid--artists">
      {list.map((a) => (
        <ArtCard key={a.id} image={a.thumbnail} title={a.name} subtitle="Artist" round onOpen={() => navigate("/artist/" + a.id)} />
      ))}
    </div>
  );

  const albumGrid = (list: typeof albums) => (
    <div className="art-grid">
      {list.map((a) => (
        <ArtCard
          key={a.id}
          image={a.thumbnail}
          title={a.name}
          subtitle={[a.artist, a.year].filter(Boolean).join(" · ") || "Album"}
          onOpen={() => navigate("/album/" + a.id)}
        />
      ))}
    </div>
  );

  const playlistGrid = (list: typeof playlists) => (
    <div className="art-grid">
      {list.map((p) => (
        <ArtCard
          key={p.id}
          image={p.thumbnail}
          title={p.name}
          subtitle={p.songCount ? p.songCount + " songs" : "Playlist"}
          onOpen={() => navigate("/playlist/" + p.id)}
        />
      ))}
    </div>
  );

  const hasResults = total > 0;
  const pending = result?.pending ?? 0;

  return (
    <div className="page">
      <PageHeader eyebrow="Search" title="What do you want to hear?" subtitle="Songs, artists, albums and playlists across every drifie source." />

      <form className="search-bar glass glass--thick glass-spot" onSubmit={(e) => { e.preventDefault(); submit(); }} role="search">
        <span className="search-bar__icon"><Icon name="search" size={22} /></span>
        <input
          className="search-bar__input"
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Songs, artists, albums, moods…"
          aria-label="Search music"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
        />
        {input && (
          <button type="button" className="search-bar__clear" onClick={clear} aria-label="Clear search">
            <Icon name="x" size={18} />
          </button>
        )}
        <button type="submit" className="btn btn--accent search-bar__go" aria-label="Search">
          <Icon name="search" size={18} />
          <span>Search</span>
        </button>
      </form>

      {!query && (
        <div className="search-home">
          {searches.length > 0 && (
            <section>
              <SectionHeader
                title="Recent searches"
                subtitle="Tap to run again"
                action={<button type="button" className="text-link" onClick={clearSearches}>Clear all</button>}
              />
              <div className="chip-row">
                {searches.map((s) => (
                  <span key={s.query} className="search-chip glass glass--thin glass-spot">
                    <button type="button" className="search-chip__go" onClick={() => submit(s.query)}>
                      <Icon name="clock" size={14} />
                      <span>{s.query}</span>
                    </button>
                    <button type="button" className="search-chip__x" onClick={() => removeSearch(s.query)} aria-label={"Remove " + s.query}>
                      <Icon name="x" size={13} />
                    </button>
                  </span>
                ))}
              </div>
            </section>
          )}
          <section>
            <SectionHeader title="Try a vibe" subtitle="Hand-picked starting points" />
            <div className="chip-row">
              {IDEAS.map((idea) => (
                <button key={idea} type="button" className="idea-chip glass glass--clear glass-spot" onClick={() => submit(idea)}>
                  <Icon name="sparkles" size={14} />
                  <span>{idea}</span>
                </button>
              ))}
            </div>
          </section>
          <EmptyState
            icon="search"
            title="Search the whole library"
            text="Type a song, an artist or just a mood. drifie checks JioSaavn, YouTube-powered results, Audius and Jamendo at once."
          />
        </div>
      )}

      {query && (
        <div className="search-results">
          <div className="search-tabs" role="tablist" aria-label="Search result types">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={"search-tab glass glass--thin glass-spot" + (tab === t.id ? " is-active" : "")}
                onClick={() => setTab(t.id)}
              >
                <span>{t.label}</span>
                {t.count != null && t.count > 0 && <span className="search-tab__count">{t.count}</span>}
              </button>
            ))}
          </div>

          {loading && total === 0 && (
            <div className="search-loading">
              <div className="result-head">
                <h2 className="result-title">Searching “{query}”</h2>
                <span className="result-status"><span className="pulse-dot" /> {Math.max(0, pending)} sources still answering</span>
              </div>
              <SkeletonRows count={6} />
            </div>
          )}

          {!loading && !hasResults && (
            <EmptyState
              icon="globe"
              title={"Nothing found for “" + query + "”"}
              text="Check the spelling, try a shorter phrase, or search a different artist. Offline tracks are always available in Library."
              action={
                <button type="button" className="btn btn--glass btn--sm" onClick={clear}>
                  <Icon name="x" size={15} />
                  <span>Clear search</span>
                </button>
              }
            />
          )}

          {hasResults && tab === "top" && (
            <div className="search-top">
              {songs.length > 0 && (
                <section>
                  <SectionHeader
                    title="Songs"
                    subtitle={songs.length + " tracks"}
                    action={
                      <div className="head-actions">
                        <button type="button" className="btn btn--accent btn--sm" onClick={() => playSong(songs, 0, "Search · " + query)}>
                          <Icon name="play" size={15} />
                          <span>Play all</span>
                        </button>
                        {songs.length > 5 && (
                          <button type="button" className="text-link" onClick={() => setTab("songs")}>See all</button>
                        )}
                      </div>
                    }
                  />
                  {songList(songs.slice(0, 5), "Search · " + query)}
                </section>
              )}

              {lossless.length > 0 && (
                <section>
                  <SectionHeader
                    title="Lossless"
                    subtitle="Audius & Jamendo originals"
                    action={
                      <div className="head-actions">
                        <button type="button" className="btn btn--glass btn--sm" onClick={() => playSong(lossless, 0, "Lossless · " + query)}>
                          <Icon name="play" size={15} />
                          <span>Play all</span>
                        </button>
                        <button type="button" className="text-link" onClick={() => setTab("lossless")}>See all</button>
                      </div>
                    }
                  />
                  {songList(lossless.slice(0, 3), "Lossless · " + query)}
                </section>
              )}

              {artists.length > 0 && (
                <section>
                  <SectionHeader title="Artists" action={<button type="button" className="text-link" onClick={() => setTab("artists")}>See all</button>} />
                  {artistGrid(artists.slice(0, 5))}
                </section>
              )}

              {albums.length > 0 && (
                <section>
                  <SectionHeader title="Albums" action={<button type="button" className="text-link" onClick={() => setTab("albums")}>See all</button>} />
                  {albumGrid(albums.slice(0, 5))}
                </section>
              )}

              {playlists.length > 0 && (
                <section>
                  <SectionHeader title="Playlists" action={<button type="button" className="text-link" onClick={() => setTab("playlists")}>See all</button>} />
                  {playlistGrid(playlists.slice(0, 5))}
                </section>
              )}

              {pending > 0 && (
                <div className="search-more glass glass--thin">
                  <span className="pulse-dot" />
                  <span>Still gathering results from {pending} source{pending === 1 ? "" : "s"}…</span>
                </div>
              )}
            </div>
          )}

          {hasResults && tab === "songs" && (
            <section>
              <SectionHeader
                title={songs.length + " songs for “" + query + "”"}
                action={
                  <button type="button" className="btn btn--accent btn--sm" onClick={() => playSong(songs, 0, "Search · " + query)}>
                    <Icon name="play" size={15} />
                    <span>Play all</span>
                  </button>
                }
              />
              {songList(songs, "Search · " + query)}
            </section>
          )}

          {hasResults && tab === "lossless" && (
            <section>
              <SectionHeader
                title={lossless.length + " lossless tracks"}
                subtitle="Original-quality uploads from Audius and Jamendo"
                action={
                  <button type="button" className="btn btn--accent btn--sm" onClick={() => playSong(lossless, 0, "Lossless · " + query)}>
                    <Icon name="play" size={15} />
                    <span>Play all</span>
                  </button>
                }
              />
              {lossless.length ? songList(lossless, "Lossless · " + query) : <EmptyState icon="disc" title="No lossless matches" text="Audius and Jamendo didn't return anything for this phrase." />}
            </section>
          )}

          {hasResults && tab === "artists" && (
            <section>
              <SectionHeader title={artists.length + " artists"} />
              {artists.length ? artistGrid(artists) : <EmptyState icon="user" title="No artists found" />}
            </section>
          )}

          {hasResults && tab === "albums" && (
            <section>
              <SectionHeader title={albums.length + " albums"} />
              {albums.length ? albumGrid(albums) : <EmptyState icon="disc" title="No albums found" />}
            </section>
          )}

          {hasResults && tab === "playlists" && (
            <section>
              <SectionHeader title={playlists.length + " playlists"} />
              {playlists.length ? playlistGrid(playlists) : <EmptyState icon="queue" title="No playlists found" />}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

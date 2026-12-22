import { create } from "zustand";

// A suggestion fetch for "next at the end of the queue" is in flight.
let nextPending = false;
// Term of the most recent (non-browse) search; older responses are dropped.
let latestSearch = "";
import type { RoomSnapshot, Track } from "./types";
import { getSocket } from "./socket";
import { apiOrigin } from "./config";
import {
  searchJioSaavn,
  searchJioSaavnPlaylists,
  searchJioSaavnArtists,
  searchJioSaavnAlbums,
  type SaavnAlbumHit,
  getJioSaavnSuggestions,
  getJioSaavnTrack,
  type SaavnPlaylist,
  type SaavnArtist,
} from "./jiosaavn";
import { searchFlacProviders, getAudiusTrack } from "./flacProviders";

interface JamState {
  // ---- Identity / room -----------------------------------------------
  myId: string | null;
  myName: string;
  myRole: "host" | "participant" | null;
  room: RoomSnapshot | null;
  hostDisconnected: boolean;
  hostReconnectGraceMs: number | null;

  // Shared audio element (whichever page is mounted owns it).
  audioRef: HTMLAudioElement | null;
  bindAudio: (el: HTMLAudioElement) => void;
  // Wall-clock timestamp of the last server room_state snapshot —
  // used to extrapolate room.positionMs for drift correction without
  // jerking the audio backward whenever a non-playback event (e.g.
  // add_to_queue) re-broadcasts the snapshot.
  lastSyncAt: number | null;
  // Last isPlaying we acted on, so add_to_queue/host_seek/rename don't
  // re-fire play()/pause() on every room_state tick.
  _lastSyncedRoomIsPlaying: boolean | null;

  // ---- Shared audio URL cache -----------------------------------------
  audioUrl: string | null;
  audioUrlExpiresAt: number | null;
  audioUrlTrackId: string | null;

  // ---- Personal playback (when not in a room) ------------------------
  personalQueue: Track[];
  personalIdx: number; // index of the currently-playing track, -1 = none
  personalPlaying: boolean;
  personalPositionMs: number;
  // When the user clicks Play, we may be inside an async fetch for the
  // audio URL. Browser autoplay policy needs the play() call to happen
  // synchronously inside a user-gesture handler (or very shortly after).
  // The audio element's `canplay` event fires from the network/audio
  // stack and is *not* inside the user-gesture window. So we set this
  // flag whenever the user requested playback and let MiniPlayer re-arm
  // audioRef.play() on the next user gesture (e.g. another ▶ click).
  playIntent: boolean;
  personalAdd: (track: Track, playNow?: boolean) => void;
  personalPlay: () => void;
  personalPause: () => void;
  personalNext: (auto?: boolean) => void;
  personalPrev: () => void;
  personalSeek: (positionMs: number) => void;
  personalRemove: (idx: number) => void;
  personalClear: () => void;
  personalPlayList: (tracks: Track[]) => void;
  personalJump: (idx: number) => void;
  acknowledgePlayIntent: () => void;
  // Personal-mode extras (Spotify/Apple-style toggles, local only).
  shuffle: boolean;
  repeatMode: "off" | "all" | "one";
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  liked: Track[];
  toggleLike: (track: Track) => void;
  // Play history (drives Most Listened + Recently Played on Home).
  history: { track: Track; plays: number; lastPlayedAt: number }[];
  recordPlay: (track: Track) => void;

  // ---- Search --------------------------------------------------------
  searchResults: Track[];
  searchPlaylists: SaavnPlaylist[];
  searchArtists: SaavnArtist[];
  searchAlbums: SaavnAlbumHit[];
  /** Home "Trending" (browse) results, kept apart from search results. */
  browseResults: Track[];
  /** Save a term to Recently Searched (submit / result tap only). */
  recordSearch: (term: string) => void;
  clearSearchedTerms: () => void;
  /** Insert right after the current song. */
  personalPlayNext: (track: Track) => void;
  setSearchResults: (tracks: Track[]) => void;
  search: (q: string, opts?: { record?: boolean; browse?: boolean }) => Promise<void>;
  /** Remove one term from Recently Searched (persisted). */
  removeSearchedTerm: (query: string) => void;
  searchedTerms: { query: string; count: number; lastAt: number }[];

  // ---- Jam lifecycle -------------------------------------------------
  createRoom: (name: string) => Promise<void>;
  joinRoom: (roomId: string, name: string) => Promise<void>;
  renameMe: (name: string) => Promise<void>;
  leaveRoom: () => void;

  // ---- Jam queue + host controls --------------------------------------
  addToQueue: (track: Track) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  next: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  /** Jam Sync button: host re-anchors the whole room, a participant re-syncs itself. */
  resync: () => Promise<void>;
  jumpToTrack: (trackId: string) => Promise<void>;
  moveInQueue: (trackId: string, direction: "up" | "down") => Promise<void>;
  removeFromQueue: (trackId: string) => Promise<void>;

  // Internal: drive audio element to authoritative state.
  _syncAudio: (room: RoomSnapshot) => Promise<void>;
  _syncPersonal: () => Promise<void>;
}

async function resolveAudioUrl(videoId: string): Promise<{ url: string; expiresAt: number }> {
  // Proxy through our backend (see server /api/audio): the server
  // resolves the upstream stream itself on every request, so the
  // URL handed to the player never expires client-side and never
  // hits direct-googlevideo playback quirks. The proxy path itself
  // has no expiry; advertise a generous window for our cache logic.
  return {
    url: `${apiOrigin()}/api/audio/${videoId}`,
    expiresAt: Date.now() + 6 * 60 * 60 * 1000,
  };
}

// Per-track cooldown for stream re-resolves after an audio error,
// so a persistently failing source does not retry in a tight loop.
const streamRetryAt = new Map<string, number>();

// ---------------------------------------------------------------------
// YouTube -> JioSaavn fallback (Render YouTube block workaround).
// The Render backend resolves YouTube through yt-dlp/InnerTube from a
// datacenter IP, which YouTube bot-gates ("Sign in to confirm you're
// not a bot") unless YT_COOKIES_TXT is set — it currently is not, so
// every YouTube track fails with "Not supported". When a YouTube track
// is played/queued, look the same song up on JioSaavn (direct CDN
// stream, no backend needed) and prefer that version. The queue then
// holds the JioSaavn track with its real streamUrl, so Jam sync and
// personal playback both work anywhere. Falls back to the original
// YouTube track unchanged when no confident JioSaavn match exists.
// ---------------------------------------------------------------------
function normWords(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\((?:official|audio|video|lyrics?|hd|4k|full).*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function jaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const sa = new Set(a);
  const sb = new Set(b);
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  const uni = new Set([...sa, ...sb]).size;
  return uni === 0 ? 0 : inter / uni;
}

const saavnMatchCache = new Map<string, Track | null>();

export async function preferSaavnVersion(track: Track): Promise<Track> {
  if (track.source === "jiosaavn" || track.source === "local" || track.streamUrl) {
    return track;
  }
  const key = `${track.title}|${track.artist}`;
  if (saavnMatchCache.has(key)) return saavnMatchCache.get(key) ?? track;
  try {
    const query = `${track.title} ${track.artist}`.trim();
    const results = await searchJioSaavn(query, 10);
    if (results.length === 0) {
      saavnMatchCache.set(key, null);
      return track;
    }
    const titleWords = normWords(track.title);
    const artistWords = normWords(track.artist);
    let best: Track | null = null;
    let bestScore = 0;
    for (const cand of results) {
      if (!cand.streamUrl) continue;
      const tScore = jaccard(titleWords, normWords(cand.title));
      const aScore = jaccard(artistWords, normWords(cand.artist));
      let score = tScore * 0.7 + aScore * 0.3;
      // Duration sanity: a match whose length is wildly off the
      // YouTube version is probably a different take/edit.
      if (track.durationSec > 0 && cand.durationSec > 0) {
        const diff = Math.abs(cand.durationSec - track.durationSec);
        if (diff > 25) score -= Math.min(0.35, diff / 300);
      }
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    // Require a reasonably confident match (Jaccard-weighted >= ~0.45
    // is roughly "same title, artist broadly matching").
    if (best && bestScore >= 0.45) {
      saavnMatchCache.set(key, best);
      return best;
    }
    saavnMatchCache.set(key, null);
    return track;
  } catch {
    return track;
  }
}

function loadLiked(): Track[] {
  try {
    const raw = localStorage.getItem("jamify:liked");
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t: any) => t?.id) : [];
  } catch {
    return [];
  }
}

function loadSearched(): JamState["searchedTerms"] {
  try {
    const raw = localStorage.getItem("jamify:searches");
    const parsed = raw ? JSON.parse(raw) : [];
    const valid: JamState["searchedTerms"] = Array.isArray(parsed)
      ? parsed.filter(
          (s: any) =>
            s?.query &&
            typeof s.count === "number" &&
            String(s.query).trim().toLowerCase() !== "pink floyd greatest hits",
        )
      : [];
    // Old builds saved every keystroke ("ch", "chee", "cheem"...). Drop
    // 1-2 letter terms and short prefixes of a longer saved term, dedupe,
    // newest first, keep 10.
    const keys = valid.map((s) => s.query.trim().toLowerCase());
    const seen = new Set<string>();
    const clean = [...valid]
      .sort((a, b) => b.lastAt - a.lastAt)
      .filter((s) => {
        const k = s.query.trim().toLowerCase();
        if (k.length <= 2 || seen.has(k)) return false;
        if (k.length <= 5 && keys.some((o) => o !== k && o.startsWith(k))) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 10);
    if (clean.length !== valid.length) {
      try {
        localStorage.setItem("jamify:searches", JSON.stringify(clean));
      } catch {
        /* ignore */
      }
    }
    return clean;
  } catch {
    return [];
  }
}

function loadHistory(): JamState["history"] {
  try {
    const raw = localStorage.getItem("jamify:history");
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((e: any) => e?.track?.id && typeof e.plays === "number")
      : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Instant launch: last session + last browse results from local storage.
// ---------------------------------------------------------------------------
const SESSION_KEY = "drifie:session";
const BROWSE_KEY = "drifie:browseCache";

function loadSession(): { queue: Track[]; idx: number; positionMs: number } {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      const queue = Array.isArray(v?.queue) ? (v.queue as Track[]) : [];
      const idx = Number.isInteger(v?.idx) ? v.idx : -1;
      if (queue.length > 0 && idx >= 0 && idx < queue.length) {
        return { queue, idx, positionMs: Math.max(0, Number(v.positionMs) || 0) };
      }
    }
  } catch {
    /* ignore */
  }
  return { queue: [], idx: -1, positionMs: 0 };
}

function loadBrowse(): { results: Track[]; playlists: SaavnPlaylist[]; artists: SaavnArtist[] } {
  try {
    const raw = localStorage.getItem(BROWSE_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      return {
        results: Array.isArray(v?.results) ? v.results : [],
        playlists: Array.isArray(v?.playlists) ? v.playlists : [],
        artists: Array.isArray(v?.artists) ? v.artists : [],
      };
    }
  } catch {
    /* ignore */
  }
  return { results: [], playlists: [], artists: [] };
}

function saveBrowse(v: { results: Track[]; playlists: SaavnPlaylist[]; artists: SaavnArtist[] }): void {
  try {
    localStorage.setItem(BROWSE_KEY, JSON.stringify(v));
  } catch {
    /* quota: ignore */
  }
}

const savedSession = loadSession();
const savedBrowse = loadBrowse();

export const useJamStore = create<JamState>((set, get) => {
  const socket = getSocket();

  // ---- Jam sync hardening (inter-phone delay fix) --------------------
  // 1) Clock offset: sample server time via /api/health and keep the
  //    lowest-RTT sample (NTP-style min-delay filter). Converting the
  //    server anchor with this offset removes the systematic
  //    transit-time lag every phone used to have.
  // 2) targetPositionMs(): the true track position "now", computed
  //    from the server anchor at call time (never a stale capture).
  // 3) Drift corrector (1s): gentle playbackRate nudge for small
  //    drift, hard seek only past 1.5s. Jam playback only.
  let clockOffsetMs: number | null = null;
  let clockBestRttMs = Infinity;
  let clockTimerStarted = false;
  let preloadAudio: HTMLAudioElement | null = null;

  const targetPositionMs = (
    snap: RoomSnapshot | null | undefined,
    syncAt: number | null,
  ): number | null => {
    if (!snap) return null;
    if (
      snap.isPlaying &&
      snap.playingStartedAt != null &&
      snap.playingOffsetMs != null &&
      clockOffsetMs != null
    ) {
      const serverNowEst = Date.now() + clockOffsetMs;
      return Math.max(0, snap.playingOffsetMs + (serverNowEst - snap.playingStartedAt));
    }
    if (snap.isPlaying && syncAt != null) {
      return snap.positionMs + Math.max(0, Date.now() - syncAt);
    }
    return snap.positionMs;
  };

  const sampleServerClock = async () => {
    try {
      const t0 = Date.now();
      const res = await fetch(`${apiOrigin()}/api/health`);
      const t1 = Date.now();
      if (!res.ok) return;
      const data: any = await res.json();
      const serverTime = Number(data?.time);
      if (!Number.isFinite(serverTime)) return;
      const rtt = t1 - t0;
      if (rtt < clockBestRttMs) {
        clockBestRttMs = rtt;
        clockOffsetMs = serverTime - Math.round((t0 + t1) / 2);
      }
    } catch {
      /* offline: keep the last offset, or fall back to receipt extrapolation */
    }
  };

  const startClockSampling = () => {
    if (clockTimerStarted) return;
    clockTimerStarted = true;
    void sampleServerClock();
    setInterval(() => {
      void sampleServerClock();
    }, 20000);
    // Drift corrector: keeps every phone locked to the server anchor
    // for the whole song, not just at room_state events. Runs every
    // 500 ms (was 1 s with a 1.5 s jump threshold, so a phone that
    // joined 1 s late crawled back over ~15 s - "late joiner not in sync").
    setInterval(correctJamDrift, 500);
  };

  // Seek-landing compensation: a seek on a phone takes time to resume
  // (decode/buffer), so it lands behind its target. Each device learns
  // that lag from its own seeks and aims ahead by it.
  let seekLagMs = 180;
  let lastSeekAt = 0;
  let lastHostReportAt = 0;
  // A phone that is (re)loading a Jam track stays muted until it is in
  // sync, then fades back to its volume, so nobody hears the catch-up
  // (SharePlay-style).
  let holdMuteUntilSynced = false;
  let holdMuteTimer = 0;
  const releaseHoldMute = (audio: HTMLAudioElement) => {
    holdMuteUntilSynced = false;
    window.clearTimeout(holdMuteTimer);
    if (!audio.muted) return;
    const targetVol = audio.volume;
    audio.volume = 0;
    audio.muted = false;
    const t0 = performance.now();
    const fade = (now: number) => {
      const k = Math.min(1, (now - t0) / 350);
      audio.volume = targetVol * k;
      if (k < 1) requestAnimationFrame(fade);
    };
    requestAnimationFrame(fade);
  };
  // iOS (WKWebView/AVPlayer) re-buffers on every playbackRate change, so
  // the speed-trim correction made iOS audio stutter ("keeps getting
  // stuck") even though sync was fine. iOS only ever does clean jumps.
  const IS_IOS =
    typeof navigator !== "undefined" &&
    (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  const jamSeek = (audio: HTMLAudioElement, targetMs: number) => {
    audio.currentTime = Math.max(0, targetMs + seekLagMs) / 1000;
    if (audio.playbackRate !== 1) audio.playbackRate = 1;
    lastSeekAt = Date.now();
  };
  const correctJamDrift = () => {
    const { room, audioRef } = get();
    if (!audioRef) return;
    if (!room?.isPlaying) {
      if (audioRef.playbackRate !== 1) audioRef.playbackRate = 1;
      return;
    }
    if (audioRef.paused || audioRef.seeking || audioRef.readyState < 3) return;
    const target = targetPositionMs(room, get().lastSyncAt);
    if (target == null || !Number.isFinite(audioRef.currentTime)) return;
    const driftMs = target - audioRef.currentTime * 1000; // > 0 = we are behind
    // HOST IS THE MASTER CLOCK. Correcting the host toward the server's
    // estimate (speed trims, jumps, mute-until-synced) made the host
    // phone lag and sometimes stall mid-song. The host now just plays;
    // if its real audio drifts from the room clock (e.g. a buffering
    // stall), it re-anchors the room to where it ACTUALLY is and every
    // guest follows the host.
    if (get().myRole === "host") {
      if (audioRef.playbackRate !== 1) audioRef.playbackRate = 1;
      if (holdMuteUntilSynced) releaseHoldMute(audioRef);
      if (Math.abs(driftMs) > 300 && Date.now() - lastHostReportAt > 2500) {
        lastHostReportAt = Date.now();
        const oneWayMs = Number.isFinite(clockBestRttMs) ? clockBestRttMs / 2 : 80;
        socket.emit("host_seek", { positionMs: Math.round(audioRef.currentTime * 1000 + oneWayMs) });
      }
      return;
    }
    const sinceSeek = Date.now() - lastSeekAt;
    // Learn this phone's seek lag from the first check after a seek.
    if (lastSeekAt && sinceSeek > 700 && sinceSeek < 2500) {
      seekLagMs = Math.min(800, Math.max(0, seekLagMs + driftMs * 0.6));
      lastSeekAt = 0;
    }
    // The host is the room's audible reference: hard-seeking it against
    // its own (estimated) anchor made the host phone stutter. Host only
    // jumps for huge gaps (e.g. back from background); otherwise trims.
    if (IS_IOS) {
      // No speed trims on iOS: tolerate small drift, one clean jump at
      // most every 3 s when clearly out.
      if (audioRef.playbackRate !== 1) audioRef.playbackRate = 1;
      if (Math.abs(driftMs) > 400 && sinceSeek > 3000) jamSeek(audioRef, target);
      if (holdMuteUntilSynced && Math.abs(driftMs) < 250) releaseHoldMute(audioRef);
      return;
    }
    const hardSeekAt = get().myRole === "host" ? 2500 : 350;
    if (Math.abs(driftMs) > hardSeekAt) {
      // Clearly out: jump straight back in (aimed ahead by the learnt lag).
      if (sinceSeek > 700) jamSeek(audioRef, target);
    } else if (Math.abs(driftMs) > 40) {
      // Small drift: proportional, inaudible speed trim (max +-6%).
      const rate = 1 + Math.max(-0.06, Math.min(0.06, driftMs / 5000));
      audioRef.playbackRate = rate;
    } else if (audioRef.playbackRate !== 1) {
      audioRef.playbackRate = 1;
    }
    if (holdMuteUntilSynced && Math.abs(driftMs) < 120) releaseHoldMute(audioRef);
  };

  // Sync button: the server re-anchored the room clock; every client
  // (host included) jumps to the live target once, then the normal
  // drift correction carries on.
  socket.on("jam_resync", () => {
    const { room, audioRef, myRole } = get();
    if (myRole === "host" || !room?.isPlaying || !audioRef || audioRef.readyState < 2) return;
    const target = targetPositionMs(room, get().lastSyncAt);
    if (target != null) jamSeek(audioRef, target);
  });

  socket.on("room_state", (room: RoomSnapshot) => {
    startClockSampling();
    set({ room, lastSyncAt: Date.now() });
    // Clear the host-disconnected banner if the host slot is filled —
    // either by ourselves (we just reclaimed) or by someone else.
    if (room.hostId) set({ hostDisconnected: false, hostReconnectGraceMs: null });
    get()._syncAudio(room);
  });

  socket.on("host_disconnected", ({ graceMs }: { graceMs: number }) => {
    // Mark the room as having a temporarily-vacant host. Playback keeps
    // going — participants hear uninterrupted music.
    set({ hostDisconnected: true, hostReconnectGraceMs: graceMs });
  });

  socket.on("room_closed", ({ reason }: { reason: string }) => {
    // Stop the audible element too, otherwise a song keeps playing
    // with an empty queue and the bar shows nothing was picked.
    const ar = get().audioRef;
    if (ar) {
      ar.pause();
      ar.removeAttribute("src");
      ar.load();
    }
    set({
      room: null,
      audioUrl: null,
      audioUrlExpiresAt: null,
      audioUrlTrackId: null,
      personalQueue: [],
      personalIdx: -1,
      personalPlaying: false,
      personalPositionMs: 0,
      playIntent: false,
      hostDisconnected: false,
      hostReconnectGraceMs: null,
    });
    alert(`Jam closed: ${reason}`);
  });

  return {
    myId: null,
    myName: localStorage.getItem("jamify:name") ?? "",
    myRole: null,
    room: null,

    audioRef: null,
    audioUrl: null,
    audioUrlExpiresAt: null,
    audioUrlTrackId: null,
    lastSyncAt: null,
    _lastSyncedRoomIsPlaying: null,

    // Last session (song + queue + position) restored paused, so the mini
    // player is there on the very first frame.
    personalQueue: savedSession.queue,
    personalIdx: savedSession.idx,
    personalPlaying: false,
    personalPositionMs: savedSession.positionMs,
    playIntent: false,
    hostDisconnected: false,
    hostReconnectGraceMs: null,
    shuffle: localStorage.getItem("jamify:shuffle") === "1",
    repeatMode:
      (localStorage.getItem("jamify:repeat") as JamState["repeatMode"]) || "off",
    liked: loadLiked(),
    history: loadHistory(),

    // Last browse results (Home) from cache; fresh ones replace them in place.
    searchResults: [],
    searchPlaylists: [],
    searchArtists: [],
    searchAlbums: [],
    browseResults: savedBrowse.results,
    searchedTerms: loadSearched(),

    bindAudio: (el) => set({ audioRef: el }),

    // ------------------------------------------------------------------
    // Personal playback
    // ------------------------------------------------------------------
    personalAdd(track, playNow) {
      // YouTube tracks cannot resolve through the Render backend
      // (bot-gate) — swap in the matching JioSaavn version when one
      // exists. Done sync-first with the original track so the tap
      // still feels instant; the swap lands a moment later and
      // _syncPersonal picks up the direct CDN URL.
      if (track.source !== "jiosaavn" && track.source !== "local" && !track.streamUrl) {
        void preferSaavnVersion(track).then((swapped) => {
          if (swapped.id === track.id) return;
          const st = get();
          const idx = st.personalQueue.findIndex(
            (t) => t.id === track.id && t.title === track.title,
          );
          if (idx === -1) return;
          const q = [...st.personalQueue];
          q[idx] = swapped;
          set({ personalQueue: q });
          if (st.personalIdx === idx) void get()._syncPersonal();
        });
      }
      const q = [...get().personalQueue, track];
      if (playNow || get().personalIdx === -1) {
        const { audioRef } = get();
        set({
          personalQueue: q,
          personalIdx: q.length - 1,
          personalPlaying: true,
          personalPositionMs: 0,
          playIntent: true,
        });
        // Call play() synchronously from the click handler so Chrome
        // sees the user-activation gesture even if src isn't set yet.
        if (audioRef) audioRef.play().catch(() => {});
      } else {
        set({ personalQueue: q });
      }
      get()._syncPersonal();
    },

    personalPlay() {
      // Called from the user-gesture context (▶ Play button). Call
      // audioRef.play() synchronously here too so the browser sees the
      // gesture, even if the audio src hasn't been resolved yet.
      const { audioRef } = get();
      set({ personalPlaying: true, playIntent: true });
      if (audioRef) {
        // Replay from the start when the previous play already ended,
        // instead of trusting the element's own ended->play behaviour.
        if (
          audioRef.duration > 0 &&
          (audioRef.ended || audioRef.currentTime >= audioRef.duration - 0.25)
        ) {
          try {
            audioRef.currentTime = 0;
          } catch {
            /* ignore */
          }
        }
        audioRef.play().catch(() => {});
      }
      get()._syncPersonal();
    },
    personalPause() {
      const { audioRef } = get();
      set({ personalPlaying: false, playIntent: false });
      if (audioRef) audioRef.pause();
      get()._syncPersonal();
    },
    personalNext(auto = false) {
      const { personalQueue, personalIdx, shuffle, repeatMode, audioRef } = get();
      if (personalIdx < 0) return;
      // Repeat one: restart the same track in place (auto-advance only;
      // a manual Next still skips, like Spotify/Apple Music).
      if (auto && repeatMode === "one") {
        if (audioRef) { audioRef.currentTime = 0; audioRef.play().catch(() => {}); }
        set({ personalPositionMs: 0, personalPlaying: true, playIntent: true });
        get()._syncPersonal();
        return;
      }
      const randomIdx = () => {
        if (personalQueue.length <= 1) return personalIdx;
        let n = personalIdx;
        for (let tries = 0; tries < 12 && n === personalIdx; tries++) {
          n = Math.floor(Math.random() * personalQueue.length);
        }
        return n;
      };
      let nextIdx = shuffle ? randomIdx() : personalIdx + 1;
      if (nextIdx >= personalQueue.length) {
        if (repeatMode === "all" && personalQueue.length > 0) {
          nextIdx = shuffle ? randomIdx() : 0;
        } else if (!auto || personalQueue[personalIdx]?.source === "jiosaavn") {
          // Endless radio (Apple Music autoplay): queue suggestions for the
          // current song and move to the first one. A manual Next never
          // stops playback or rewinds: while suggestions load the current
          // song keeps playing, and if none are found it just continues.
          if (nextPending) return;
          nextPending = true;
          const cur = personalQueue[personalIdx];
          const baseQueue = personalQueue;
          void (async () => {
            try {
              let seedId = cur.source === "jiosaavn" ? cur.id : "";
              if (!seedId) {
                const hit = (await searchJioSaavn(`${cur.title} ${cur.artist}`, 1))[0];
                seedId = hit?.id ?? "";
              }
              if (!seedId) throw new Error("no seed");
              const fresh = (await getJioSaavnSuggestions(seedId, 15)).filter(
                (t) => !baseQueue.some((x) => x.id === t.id),
              );
              if (fresh.length === 0) throw new Error("no suggestions");
              // The user may have picked another song meanwhile.
              if (get().personalQueue !== baseQueue || get().personalIdx !== personalIdx) return;
              const merged = [...baseQueue, ...fresh];
              set({
                personalQueue: merged,
                personalIdx: baseQueue.length,
                personalPositionMs: 0,
                personalPlaying: true,
                playIntent: true,
              });
              const ar = get().audioRef;
              if (ar) ar.play().catch(() => {});
              get()._syncPersonal();
            } catch {
              // Song finished on its own with nothing to follow: stop at the end.
              if (auto) {
                set({ personalPlaying: false, personalPositionMs: 0, playIntent: false });
                get()._syncPersonal();
              }
            } finally {
              nextPending = false;
            }
          })();
          return;
        } else {
          set({ personalPlaying: false, personalPositionMs: 0, playIntent: false });
          get()._syncPersonal();
          return;
        }
      }
      set({ personalIdx: nextIdx, personalPositionMs: 0, personalPlaying: true, playIntent: true });

      if (audioRef) audioRef.play().catch(() => {});
      get()._syncPersonal();
    },
    personalPrev() {
      const { personalIdx } = get();
      if (personalIdx <= 0) {
        if (personalIdx === 0) get().personalSeek(0);
        return;
      }
      set({ personalIdx: personalIdx - 1, personalPositionMs: 0, personalPlaying: true, playIntent: true });
      const { audioRef } = get();
      if (audioRef) audioRef.play().catch(() => {});
      get()._syncPersonal();
    },
    personalSeek(positionMs) {
      set({ personalPositionMs: Math.max(0, positionMs) });
      get()._syncPersonal();
    },
    personalRemove(idx) {
      const { personalQueue, personalIdx } = get();
      const q = personalQueue.filter((_, i) => i !== idx);
      let nextIdx = personalIdx;
      if (idx < personalIdx) nextIdx = personalIdx - 1;
      else if (idx === personalIdx) nextIdx = -1;
      set({ personalQueue: q, personalIdx: nextIdx });
      get()._syncPersonal();
    },
    personalClear() {
      const s = get();
      const current =
        s.personalIdx >= 0 ? s.personalQueue[s.personalIdx] : undefined;
      if (!current) {
        const { audioRef } = s;
        set({ personalQueue: [], personalIdx: -1, personalPlaying: false, personalPositionMs: 0, playIntent: false });
        if (audioRef) {
          audioRef.pause();
          audioRef.removeAttribute("src");
          audioRef.load();
        }
        return;
      }
      // Clear only the upcoming queue: the currently playing song
      // keeps playing untouched (same src/position, no restart).
      set({ personalQueue: [current], personalIdx: 0 });
    },

    acknowledgePlayIntent: () => set({ playIntent: false }),

    personalPlayList(tracks) {
      if (!tracks || tracks.length === 0) return;
      const { audioRef } = get();
      set({
        personalQueue: tracks,
        personalIdx: 0,
        personalPlaying: true,
        personalPositionMs: 0,
        playIntent: true,
      });

      if (audioRef) audioRef.play().catch(() => {});
      get()._syncPersonal();
    },
    personalJump(idx) {
      const { personalQueue, audioRef } = get();
      if (idx < 0 || idx >= personalQueue.length) return;
      set({
        personalIdx: idx,
        personalPositionMs: 0,
        personalPlaying: true,
        playIntent: true,
      });

      if (audioRef) audioRef.play().catch(() => {});
      get()._syncPersonal();
    },

    toggleShuffle() {
      const next = !get().shuffle;
      try { localStorage.setItem("jamify:shuffle", next ? "1" : "0"); } catch { /* ignore */ }
      set({ shuffle: next });
    },
    cycleRepeat() {
      const cur = get().repeatMode;
      const next: JamState["repeatMode"] =
        cur === "off" ? "all" : cur === "all" ? "one" : "off";
      try { localStorage.setItem("jamify:repeat", next); } catch { /* ignore */ }
      set({ repeatMode: next });
    },
    toggleLike(track) {
      const liked = get().liked;
      const exists = liked.some((t) => t.id === track.id);
      const next = exists
        ? liked.filter((t) => t.id !== track.id)
        : [{ ...track, addedAt: Date.now() }, ...liked];
      try { localStorage.setItem("jamify:liked", JSON.stringify(next)); } catch { /* ignore */ }
      set({ liked: next });
    },
    recordPlay(track) {
      const h = [...get().history];
      const i = h.findIndex((e) => e.track.id === track.id);
      if (i >= 0) {
        h[i] = { track, plays: h[i].plays + 1, lastPlayedAt: Date.now() };
      } else {
        h.unshift({ track, plays: 1, lastPlayedAt: Date.now() });
      }
      const trimmed = h
        .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
        .slice(0, 50);
      try {
        localStorage.setItem("jamify:history", JSON.stringify(trimmed));
      } catch {
        /* ignore */
      }
      set({ history: trimmed });
    },

    // ------------------------------------------------------------------
    // Jam lifecycle
    // ------------------------------------------------------------------
    async createRoom(name) {
      localStorage.setItem("jamify:name", name);
      const sock = getSocket();
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () =>
            reject(
              new Error(
                "Jam server did not answer. Check your internet and try again.",
              ),
            ),
          60000,
        );
        sock.emit("create_room", { name }, (resp: any) => {
          clearTimeout(timer);
          if (!resp.ok) return reject(new Error(resp.error));
          if (resp.hostSecret) {
            try {
              localStorage.setItem(`jamify:host-secret:${resp.room.id}`, resp.hostSecret);
            } catch {
              /* ignore quota errors */
            }
          }
          set({ myId: resp.you.id, myName: name, myRole: "host", room: resp.room });
          resolve();
        });
      });
    },

    async joinRoom(roomId, name) {
      localStorage.setItem("jamify:name", name);
      let hostSecret: string | undefined;
      try {
        hostSecret = localStorage.getItem(`jamify:host-secret:${roomId.toUpperCase()}`) ?? undefined;
      } catch {
        /* ignore */
      }
      const sock = getSocket();
      // A re-join means a fresh connection; the previous-sync bookkeeping
      // (especially `_lastSyncedRoomIsPlaying`) is stale. If the room is
      // still playing when we get back in, the play()/pause() branch in
      // _syncAudio would short-circuit and audio would never restart.
      set({ _lastSyncedRoomIsPlaying: null });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () =>
            reject(
              new Error(
                "Jam server did not answer. Check your internet and try again.",
              ),
            ),
          60000,
        );
        sock.emit(
          "join_room",
          { roomId: roomId.toUpperCase(), name, hostSecret },
          (resp: any) => {
            clearTimeout(timer);
            if (!resp.ok) return reject(new Error(resp.error));
            // If we were a previous host reclaiming, store the secret
            // back (it matches) and adopt host role; otherwise clear it
            // so we don't accidentally try to claim again later.
            if (resp.reclaimed) {
              try {
                localStorage.setItem(
                  `jamify:host-secret:${resp.room.id}`,
                  hostSecret ?? "",
                );
              } catch {
                /* ignore */
              }
              set({ myId: resp.you.id, myName: name, myRole: "host", room: resp.room });
            } else {
              try {
                localStorage.removeItem(`jamify:host-secret:${resp.room.id}`);
              } catch {
                /* ignore */
              }
              set({
                lastSyncAt: Date.now(),
                myId: resp.you.id,
                myName: name,
                myRole: "participant",
                room: resp.room,
              });
            }
            resolve();
          },
        );
      });
    },

    async renameMe(name) {
      const trimmed = String(name ?? "").trim().slice(0, 32);
      if (!trimmed) return;
      localStorage.setItem("jamify:name", trimmed);
      set({ myName: trimmed });
      // If in a room, tell the server so other participants see the new name.
      if (get().room) {
        const sock = getSocket();
        await new Promise<void>((resolve) => {
          sock.emit("rename", { name: trimmed }, (resp: any) => {
            resolve();
          });
        });
      }
    },

    leaveRoom() {
      // Forget any stored host secret so it doesn't follow the user.
      try {
        if (typeof window !== "undefined") {
          for (const key of Object.keys(localStorage)) {
            if (key.startsWith("jamify:host-secret:")) localStorage.removeItem(key);
          }
        }
      } catch {
        /* ignore */
      }
      window.location.href = "/";
    },

    // ------------------------------------------------------------------
    // Search + jam queue + host controls
    // ------------------------------------------------------------------
    setSearchResults: (tracks) => set({ searchResults: tracks }),
    removeSearchedTerm(query) {
      const key = query.trim().toLowerCase();
      const next = get().searchedTerms.filter((s) => s.query.trim().toLowerCase() !== key);
      try {
        localStorage.setItem("jamify:searches", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      set({ searchedTerms: next });
    },
    async search(q, opts) {
      const term = String(q ?? "").trim();
      // Live (as-you-type) searches are never saved; the search screen
      // calls recordSearch() on submit or when a result is tapped.
      if (term && opts?.record === true) get().recordSearch(term);
      if (!opts?.browse) latestSearch = term;
      try {
        // JioSaavn first: direct public API, no backend needed for
        // personal listening (works with our server off / in the APK
        // on any network). Falls through to the backend YouTube
        // search below when both mirrors are unreachable.
        const [songs, flacTracks, playlists, artists, albums] = await Promise.all([
          searchJioSaavn(q, 25),
          searchFlacProviders(q, 15),
          searchJioSaavnPlaylists(q, 12),
          searchJioSaavnArtists(q, 12),
          searchJioSaavnAlbums(q, 12).catch(() => [] as SaavnAlbumHit[]),
        ]);
        if (
          songs.length > 0 ||
          flacTracks.length > 0 ||
          playlists.length > 0 ||
          artists.length > 0
        ) {
          // JioSaavn hits stay on top (mainstream catalog unchanged);
          // Jamendo (true FLAC stream) / Audius results follow.
          if (opts?.browse) {
            set({ browseResults: [...songs, ...flacTracks] });
            saveBrowse({ results: [...songs, ...flacTracks], playlists, artists });
            return;
          }
          // A newer search may have started meanwhile: only the latest wins.
          if (term !== latestSearch) return;
          set({
            searchResults: [...songs, ...flacTracks],
            searchPlaylists: playlists,
            searchArtists: artists,
            searchAlbums: albums,
          });
          return;
        }
      } catch {
        /* fall through to backend search */
      }
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        try {
          const res = await fetch(`${apiOrigin()}/api/search?q=${encodeURIComponent(q)}`, {
            signal: ctrl.signal,
          });
          const data = await res.json();
          if (opts?.browse) set({ browseResults: data.tracks ?? [] });
          else if (term === latestSearch) set({ searchResults: data.tracks ?? [], searchPlaylists: [], searchArtists: [], searchAlbums: [] });
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // Server unreachable (PC off / not on same WiFi): fail soft to an
        // empty result instead of leaving the spinner hanging forever.
        if (!opts?.browse && term === latestSearch) set({ searchResults: [], searchPlaylists: [], searchArtists: [], searchAlbums: [] });
      }
    },

    recordSearch(term) {
      const q = String(term ?? "").trim();
      if (q.length < 2 || q.toLowerCase() === "pink floyd greatest hits") return;
      const key = q.toLowerCase();
      const rest = get().searchedTerms.filter((s) => s.query.trim().toLowerCase() !== key);
      const prev = get().searchedTerms.find((s) => s.query.trim().toLowerCase() === key);
      const next = [{ query: q, count: (prev?.count ?? 0) + 1, lastAt: Date.now() }, ...rest].slice(0, 10);
      try {
        localStorage.setItem("jamify:searches", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      set({ searchedTerms: next });
    },

    clearSearchedTerms() {
      try {
        localStorage.setItem("jamify:searches", "[]");
      } catch {
        /* ignore */
      }
      set({ searchedTerms: [] });
    },

    personalPlayNext(track) {
      const { personalQueue, personalIdx } = get();
      if (personalIdx < 0) {
        get().personalAdd(track, true);
        return;
      }
      const q = personalQueue.filter((t, i) => i <= personalIdx || t.id !== track.id);
      q.splice(personalIdx + 1, 0, track);
      set({ personalQueue: q });
    },

    async addToQueue(track) {
      // YouTube -> JioSaavn swap first (see preferSaavnVersion): the
      // queued track then carries a direct CDN URL every phone can
      // play, even while the Render backend cannot resolve YouTube.
      track = await preferSaavnVersion(track);
      // Queue immediately. The old code awaited a YouTube stream resolve
      // (up to 3.5 s) before emitting, which froze the host's UI on every
      // add. A still-YouTube track is warmed in the background instead;
      // each client resolves it when it plays.
      if (!track.streamUrl && track.source !== "jiosaavn") {
        const id = track.id;
        void resolveAudioUrl(id).catch(() => {});
      }
      const sock = getSocket();
      await new Promise<void>((resolve, reject) => {
        sock.emit("add_to_queue", { track }, (resp: any) => {
          if (!resp?.ok) return reject(new Error(resp?.error));
          resolve();
        });
      });
    },

    async play() {
      getSocket().emit("host_play", {});
    },
    async resync() {
      const { myRole, room, audioRef } = get();
      if (!room) return;
      if (myRole === "host") {
        // Server re-anchors at its live position and broadcasts
        // room_state + jam_resync; every phone (us too) jumps on receipt.
        // An older server without host_resync never answers: fall back
        // to re-syncing this phone only (below) after 3 s.
        const ok = await new Promise<boolean>((resolve) => {
          getSocket()
            .timeout(3000)
            .emit("host_resync", {}, (err: any, resp: any) => resolve(!err && !!resp?.ok));
        });
        if (ok) return;
      }
      // Participant: fresh clock sample, then jump to the live position.
      clockBestRttMs = Infinity;
      await sampleServerClock();
      const target = targetPositionMs(get().room ?? room, get().lastSyncAt);
      if (audioRef && target != null && (get().room ?? room).isPlaying) {
        jamSeek(audioRef, target);
      }
    },
    async pause() {
      getSocket().emit("host_pause", {});
    },
    async next() {
      getSocket().emit("host_next", {});
    },
    async seek(positionMs) {
      getSocket().emit("host_seek", { positionMs });
    },
    async jumpToTrack(trackId) {
      getSocket().emit("host_jump", { trackId });
    },
    async moveInQueue(trackId, direction) {
      getSocket().emit("host_queue_move", { trackId, direction });
    },
    async removeFromQueue(trackId) {
      getSocket().emit("host_queue_remove", { trackId });
    },

    // ------------------------------------------------------------------
    // Audio sync helpers
    // ------------------------------------------------------------------
async _syncAudio(room) {
      const { audioRef, audioUrl, audioUrlExpiresAt, audioUrlTrackId } = get();
      const wantTrackId = room.currentTrackId;
      if (!wantTrackId) {
        audioRef?.pause();
        if (audioRef) {
          audioRef.removeAttribute("src");
          audioRef.load();
        }
        set({ audioUrl: null, audioUrlExpiresAt: null, audioUrlTrackId: null });
        return;
      }

      let url = audioUrl;
      let expiresAt = audioUrlExpiresAt;
      let needSrcUpdate = false;
      const jamTrack = room.queue.find((t) => t.id === wantTrackId) ?? null;
      const srcExpired = (expiresAt ?? 0) < Date.now() + 30_000;
      const jamStreamStale =
        jamTrack?.streamExpiresAt != null &&
        jamTrack.streamExpiresAt < Date.now() + 30_000;
      const jamSrcBroken = audioRef?.error != null;
      if (
        jamTrack?.streamUrl &&
        !jamStreamStale &&
        !jamSrcBroken &&
        (audioUrlTrackId !== wantTrackId || srcExpired || !url)
      ) {
        // JioSaavn track queued in the room: its CDN stream URL
        // travelled with the track object, play it directly.
        url = jamTrack.streamUrl;
        expiresAt = jamTrack.streamExpiresAt ?? Date.now() + 4 * 60 * 60 * 1000;
        set({ audioUrl: url, audioUrlExpiresAt: expiresAt, audioUrlTrackId: wantTrackId });
        needSrcUpdate = true;
      } else if (
        audioUrlTrackId !== wantTrackId ||
        !audioUrl ||
        srcExpired ||
        jamStreamStale ||
        jamSrcBroken
      ) {
        try {
          let freshUrl: string | null = null;
          let freshExpires = Date.now() + 4 * 60 * 60 * 1000;
          if (jamTrack?.source === "jiosaavn") {
            const fresh = await getJioSaavnTrack(wantTrackId);
            if (fresh?.streamUrl) freshUrl = fresh.streamUrl;
          }
          if (jamTrack?.source === "audius") {
            const fresh = await getAudiusTrack(wantTrackId);
            if (fresh?.streamUrl) freshUrl = fresh.streamUrl;
          }
          if (!freshUrl) {
            const r = await resolveAudioUrl(wantTrackId);
            freshUrl = r.url;
            freshExpires = r.expiresAt;
          }
          url = freshUrl;
          expiresAt = freshExpires;
          set({ audioUrl: url, audioUrlExpiresAt: expiresAt, audioUrlTrackId: wantTrackId });
          needSrcUpdate = true;
        } catch (err) {
          console.error("stream resolve failed", err);
          return;
        }
      }

      if (!audioRef || !url) return;
      // Recovery: an earlier load that errored (slow first resolve,
      // expired direct URL) leaves the element broken while
      // audioUrlTrackId already matches — force a fresh load of the
      // same (proxy) URL instead of staying stuck on "Not supported".
      const srcBroken =
        audioRef.error != null || audioRef.networkState === 3;
      // Only reset src when we just fetched — never on trackId equality,
      // otherwise the reload kills in-progress playback.
      if (needSrcUpdate || srcBroken) {
        // After a page refresh the user-gesture window is gone; the
        // browser would reject any unmuteable play(). Mute the audio
        // element first — muted playback is allowed to autoplay — then
        // unmute on canplay so the user hears full-volume audio without
        // a manual click. The personal-mode block does the same.
        const wasMuted = audioRef.muted;
        if (!wasMuted) audioRef.muted = true;
        audioRef.playbackRate = 1;
        audioRef.src = url;
        audioRef.load();
        // currentTime set before metadata loads is silently ignored by
        // most browsers. Re-apply once loadedmetadata fires, using a
        // FRESH target computed at that moment — not a value captured
        // when load() started. Capturing it at load time was the main
        // inter-phone delay: however long buffering took (often 1-3s),
        // that phone stayed exactly that far behind the host forever.
        const freshTarget = () => targetPositionMs(get().room ?? room, get().lastSyncAt);
        const seekToFresh = () => {
          const t = freshTarget();
          if (t != null && Math.abs(audioRef.currentTime * 1000 - t) > 200) {
            audioRef.currentTime = t / 1000;
          }
        };
        const onLoaded = () => {
          seekToFresh();
          audioRef.removeEventListener("loadedmetadata", onLoaded);
        };
        const onCanPlay = () => {
          // Seek to the live position BEFORE starting playback, so
          // the first audible sample is already in sync. Muted
          // playback from load() usually bypasses the autoplay gate.
          const live = get().room ?? room;
          if (live.isPlaying) {
            seekToFresh();
            if (audioRef.paused) audioRef.play().catch(() => {});
          }
          if (!wasMuted && audioRef.muted) {
            if (live.isPlaying && get().myRole !== "host") {
              // Stay silent until the drift corrector reports in-sync
              // (max 6 s as a safety net), then fade in.
              holdMuteUntilSynced = true;
              window.clearTimeout(holdMuteTimer);
              holdMuteTimer = window.setTimeout(() => releaseHoldMute(audioRef), 6000);
            } else {
              audioRef.muted = false;
            }
          }
          audioRef.removeEventListener("canplay", onCanPlay);
        };
        // Starting playback at a fresh position can take up to ~1 s on a
        // phone; re-check right after sound actually starts so a late
        // joiner snaps into sync instead of starting behind.
        const onPlaying = () => {
          audioRef.removeEventListener("playing", onPlaying);
          for (const ms of [250, 900]) window.setTimeout(correctJamDrift, ms);
        };
        audioRef.addEventListener("playing", onPlaying);
        audioRef.addEventListener("loadedmetadata", onLoaded);
        audioRef.addEventListener("canplay", onCanPlay);
      }

      // Extrapolate the server's room.positionMs to "now" using the
      // lastSyncAt timestamp. Without this, drift against an audio that's
      // been playing for N seconds would be ~N * 1000 — and any unrelated
      // room_state broadcast (e.g. add_to_queue) would jerk the audio
      // back to the snapshot's stale position.
      // Fresh anchor conversion (with clock offset when sampled).
      const extrapolatedMs =
        targetPositionMs(get().room ?? room, get().lastSyncAt) ?? room.positionMs;

      const driftMs = Math.abs(audioRef.currentTime * 1000 - extrapolatedMs);
      const target = extrapolatedMs / 1000;

      // Only call play()/pause() when isPlaying actually changed
      // compared to what we last synced — otherwise we keep restarting
      // playback on every room_state tick (e.g. add_to_queue, rename).
      const prevIsPlaying = get()._lastSyncedRoomIsPlaying;
      if (room.isPlaying !== prevIsPlaying) {
        if (room.isPlaying) {
          if (audioRef.paused) await audioRef.play().catch(() => {});
        } else {
          if (!audioRef.paused) audioRef.pause();
        }
        set({ _lastSyncedRoomIsPlaying: room.isPlaying });
      }

      // Same rule as the drift corrector: the host is not yanked by
      // every room_state (queue edits etc.), only by huge gaps.
      if (get().myRole !== "host" && driftMs > 500) {
        audioRef.currentTime = target;
        audioRef.playbackRate = 1;
      }

      // Preload the next track when it has a direct CDN URL, so the
      // next transition starts instantly on every phone. Proxy
      // (YouTube) URLs are skipped: resolving them early would make
      // the server do yt-dlp work for tracks that may never play.
      try {
        const curIdx = room.queue.findIndex((t) => t.id === wantTrackId);
        const nextTrack = curIdx >= 0 ? room.queue[curIdx + 1] : undefined;
        const nextUrl = nextTrack?.streamUrl;
        if (nextUrl && !nextUrl.includes("/api/audio/") && !nextUrl.includes("googlevideo")) {
          if (typeof document !== "undefined") {
            if (!preloadAudio) preloadAudio = document.createElement("audio");
            if (preloadAudio.src !== nextUrl) {
              preloadAudio.preload = "auto";
              preloadAudio.src = nextUrl;
              preloadAudio.load();
            }
          }
        }
      } catch {
        /* preload is best-effort */
      }
    },

    async _syncPersonal() {
      const { audioRef, personalQueue, personalIdx, personalPlaying, personalPositionMs } = get();
      // Jam drift correction may have nudged the rate; personal mode
      // always plays at exactly 1x.
      if (audioRef && audioRef.playbackRate !== 1) audioRef.playbackRate = 1;
      const track = personalIdx >= 0 ? personalQueue[personalIdx] : null;
      if (!track) {
        audioRef?.pause();
        if (audioRef) {
          audioRef.removeAttribute("src");
          audioRef.load();
        }
        set({ audioUrl: null, audioUrlExpiresAt: null, audioUrlTrackId: null });
        return;
      }

      let { audioUrl, audioUrlExpiresAt, audioUrlTrackId } = get();
      let needSrcUpdate = false;
      const srcExpired = (audioUrlExpiresAt ?? 0) < Date.now() + 30_000;
      const streamStale =
        track.streamExpiresAt != null && track.streamExpiresAt < Date.now() + 30_000;
      const srcBroken = audioRef?.error != null;
      const canRetry = Date.now() - (streamRetryAt.get(track.id) ?? 0) > 10_000;
      const needsResolve =
        audioUrlTrackId !== track.id ||
        !audioUrl ||
        srcExpired ||
        streamStale ||
        (srcBroken && canRetry);
      if (
        track.streamUrl &&
        !streamStale &&
        !srcBroken &&
        (audioUrlTrackId !== track.id || srcExpired || !audioUrl)
      ) {
        // Fresh-enough CDN stream URL travels with the track, so
        // playback never calls the backend resolver (server can be off).
        audioUrl = track.streamUrl;
        audioUrlExpiresAt = track.streamExpiresAt ?? Date.now() + 4 * 60 * 60 * 1000;
        audioUrlTrackId = track.id;
        set({ audioUrl, audioUrlExpiresAt, audioUrlTrackId });
        needSrcUpdate = true;
      } else if (needsResolve) {
        try {
          streamRetryAt.set(track.id, Date.now());
          let freshUrl: string | null = null;
          let freshExpires = Date.now() + 4 * 60 * 60 * 1000;
          if (track.source === "jiosaavn") {
            const fresh = await getJioSaavnTrack(track.id);
            if (fresh?.streamUrl) {
              freshUrl = fresh.streamUrl;
              const q = get().personalQueue.map((t) =>
                t.id === track.id
                  ? { ...t, streamUrl: fresh.streamUrl, streamExpiresAt: freshExpires }
                  : t,
              );
              set({ personalQueue: q });
            }
          }
          if (track.source === "audius") {
            const fresh = await getAudiusTrack(track.id);
            if (fresh?.streamUrl) {
              freshUrl = fresh.streamUrl;
              const q = get().personalQueue.map((t) =>
                t.id === track.id
                  ? { ...t, streamUrl: fresh.streamUrl, streamExpiresAt: freshExpires }
                  : t,
              );
              set({ personalQueue: q });
            }
          }
          if (!freshUrl && track.streamUrl && !streamStale && !srcBroken) {
            freshUrl = track.streamUrl;
            freshExpires = track.streamExpiresAt ?? freshExpires;
          }
          if (!freshUrl) {
            const r = await resolveAudioUrl(track.id);
            freshUrl = r.url;
            freshExpires = r.expiresAt;
          }
          audioUrl = freshUrl;
          audioUrlExpiresAt = freshExpires;
          audioUrlTrackId = track.id;
          set({ audioUrl, audioUrlExpiresAt, audioUrlTrackId });
          needSrcUpdate = true;
        } catch (err) {
          console.error("personal stream resolve failed", err);
          return;
        }
      }

      if (!audioRef || !audioUrl) return;
      if (needSrcUpdate) {
        // Mute-autoplay trick: after a page refresh the user gesture is
        // gone. Mute first so the browser allows autoplay, then unmute
        // and (re)try play on canplay so the user hears full-volume audio.
        const wasMuted = audioRef.muted;
        if (!wasMuted) audioRef.muted = true;
        audioRef.src = audioUrl;
        audioRef.load();
        // Restored session (or a reload after a seek): continue where it was.
        if (personalPositionMs > 1000) {
          const startAt = personalPositionMs / 1000;
          const onMeta = () => {
            try {
              if (audioRef.currentTime < 0.5) audioRef.currentTime = startAt;
            } catch {
              /* ignore */
            }
            audioRef.removeEventListener("loadedmetadata", onMeta);
          };
          audioRef.addEventListener("loadedmetadata", onMeta);
        }
        const onCanPlay = () => {
          if (personalPlaying && audioRef.paused) {
            audioRef.play().catch(() => {});
          }
          if (!wasMuted && audioRef.muted) audioRef.muted = false;
          audioRef.removeEventListener("canplay", onCanPlay);
        };
        audioRef.addEventListener("canplay", onCanPlay);
      }
      // In personal mode the audio element is the source of truth — no
      // drift correction. personalPositionMs is only updated by personalSeek,
      // which already sets audioRef.currentTime directly.
      if (personalPlaying) {
        if (audioRef.paused && audioRef.readyState >= 2) {
          audioRef.play().catch(() => {});
        } else if (audioRef.paused && audioRef.readyState < 2) {
          // Audio is still loading; the canplay handler will resume.
        }
      } else {
        if (!audioRef.paused) audioRef.pause();
      }
    },
  } as JamState;
});

// Persist the personal session (queue around the current song + position)
// so the next launch restores it instantly. Cheap: only on song/queue change
// and when the app goes to the background.
function persistSession(): void {
  try {
    const st = useJamStore.getState();
    if (st.room || st.personalIdx < 0) return;
    const start = Math.max(0, st.personalIdx - 20);
    const queue = st.personalQueue.slice(start, st.personalIdx + 30);
    const positionMs = st.audioRef ? Math.round(st.audioRef.currentTime * 1000) : st.personalPositionMs;
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ queue, idx: st.personalIdx - start, positionMs }),
    );
  } catch {
    /* ignore */
  }
}
useJamStore.subscribe((s, prev) => {
  if (s.personalQueue !== prev.personalQueue || s.personalIdx !== prev.personalIdx) persistSession();
});
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persistSession();
  });
  window.addEventListener("pagehide", persistSession);
}

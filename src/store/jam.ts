import { create } from "zustand";
import { apiBase, jamUrl } from "../core/config";
import { shareContent, copyText } from "../core/share";
import { getSocket } from "../core/socket";
import { readStore, writeStore } from "../core/storage";
import type { Member, RoomSnapshot, Track } from "../core/types";
import { useMusicStore, type JamMode } from "./music";

export type JamConnection = "connecting" | "connected" | "offline";

interface SavedSecret {
  secret: string;
  at: number;
}

export interface JamState {
  connection: JamConnection;
  room: RoomSnapshot | null;
  me: Member | null;
  hostSecret: string | null;
  hostOffline: boolean;
  joining: boolean;
  error: string | null;
  clockOffsetMs: number;
  recentRoom: string | null;

  createRoom: (name: string) => Promise<string | null>;
  joinRoom: (roomId: string, name: string) => Promise<boolean>;
  leaveRoom: () => void;
  addTrack: (track: Track, silent?: boolean) => Promise<boolean>;
  addTracks: (tracks: Track[]) => Promise<void>;
  hostPlay: () => Promise<void>;
  hostPause: () => Promise<void>;
  hostNext: () => Promise<void>;
  hostSeekMs: (ms: number) => Promise<void>;
  hostJump: (trackId: string) => Promise<void>;
  hostMove: (trackId: string, direction: "up" | "down") => Promise<void>;
  hostRemove: (trackId: string) => Promise<void>;
  hostResync: () => Promise<void>;
  renameMe: (name: string) => Promise<void>;
  shareInvite: () => Promise<void>;
  clearError: () => void;
}

function errText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === "string" && e) return e;
  return "Something went wrong";
}

function saveSecret(roomId: string, secret: string): void {
  writeStore("jam." + roomId.toUpperCase(), { secret, at: Date.now() } satisfies SavedSecret);
}

function loadSecret(roomId: string): string | null {
  const saved = readStore<SavedSecret | null>("jam." + roomId.toUpperCase(), null);
  if (!saved?.secret) return null;
  if (saved.at && Date.now() - saved.at > 6 * 60 * 60 * 1000) return null;
  return saved.secret;
}

export function roomPositionMs(snap: RoomSnapshot, offsetMs: number, now = Date.now()): number {
  if (snap.isPlaying && snap.playingStartedAt != null) {
    return Math.max(0, (snap.playingOffsetMs ?? 0) + (now + offsetMs - snap.playingStartedAt));
  }
  return Math.max(0, snap.playingOffsetMs ?? snap.positionMs ?? 0);
}

function emitAck<T = any>(event: string, payload: unknown, timeoutMs = 9000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const sock = getSocket();
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("Server didn't respond. Check your connection."));
    }, timeoutMs);
    sock.emit(event, payload, (resp: T) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(resp);
    });
  });
}

function bindPlayerToRoom(snapshot: RoomSnapshot, forceSync = false): void {
  const socket = getSocket();
  const myId = socket.id ?? "";
  const offset = (snapshot.serverNowMs ?? Date.now()) - Date.now();
  const self = snapshot.members.find((m) => m.id === myId) ?? null;
  const prev = useJamStore.getState();
  useJamStore.setState({
    room: snapshot,
    clockOffsetMs: offset,
    hostOffline: snapshot.hostId == null,
    me: self ?? prev.me,
  });

  const music = useMusicStore.getState();
  if (!snapshot.queue.length || !snapshot.currentTrackId) {
    return;
  }
  const currentIdx = Math.max(
    0,
    snapshot.queue.findIndex((t) => t.id === snapshot.currentTrackId),
  );
  const queue = snapshot.queue.slice(currentIdx);
  const want = queue[0];
  const cur = music.queue[music.index];
  const isHost = !!myId && snapshot.hostId === myId;
  const mode: JamMode = isHost ? "host" : "listener";
  const pos = roomPositionMs(snapshot, offset);

  if (!cur || cur.id !== want.id || music.jamRoomId !== snapshot.id || music.jamMode !== mode) {
    music.loadJamQueue(queue, {
      playing: snapshot.isPlaying,
      positionMs: pos,
      roomId: snapshot.id,
      mode,
      label: "Jam · " + snapshot.id,
    });
  } else {
    music.syncJam(snapshot.isPlaying, pos, forceSync, isHost ? 1600 : 750);
  }
}

function jamTick(): void {
  const st = useJamStore.getState();
  const room = st.room;
  if (!room || !room.currentTrackId || !room.queue.length) return;
  const music = useMusicStore.getState();
  if (music.jamRoomId !== room.id) return;
  const sock = getSocket();
  const isHost = !!sock.id && room.hostId === sock.id;
  if (music.jamMode === "host" && !isHost) return;
  const pos = roomPositionMs(room, st.clockOffsetMs);
  music.syncJam(room.isPlaying, pos, false, isHost ? 1800 : 900);
}

function jamEndedHook(): void {
  const st = useJamStore.getState();
  const room = st.room;
  if (!room) return;
  const sock = getSocket();
  if (sock.id && room.hostId === sock.id) {
    void st.hostNext();
    return;
  }
  const pos = roomPositionMs(room, st.clockOffsetMs);
  useMusicStore.getState().syncJam(room.isPlaying, pos, true);
}

async function ackAction(event: string, payload: unknown): Promise<boolean> {
  const music = useMusicStore.getState();
  try {
    const resp = await emitAck<{ ok?: boolean; error?: string }>(event, payload);
    if (!resp?.ok) throw new Error(resp?.error ?? "Action failed");
    useJamStore.setState({ error: null });
    return true;
  } catch (e) {
    const msg = errText(e);
    useJamStore.setState({ error: msg });
    music.pushToast(msg, "error");
    return false;
  }
}

export const useJamStore = create<JamState>()((set, get) => ({
    connection: "connecting",
    room: null,
    me: null,
    hostSecret: null,
    hostOffline: false,
    joining: false,
    error: null,
    clockOffsetMs: 0,
    recentRoom: readStore<string | null>("jam.recent", null),

    createRoom: async (name) => {
      const clean = name.trim().slice(0, 32) || useMusicStore.getState().profile.name || "Host";
      set({ joining: true, error: null });
      try {
        const resp = await emitAck<{
          ok?: boolean;
          you?: Member;
          room?: RoomSnapshot;
          hostSecret?: string;
          error?: string;
        }>("create_room", { name: clean });
        if (!resp?.ok || !resp.room) throw new Error(resp?.error ?? "Couldn't create room");
        const roomId = resp.room.id;
        const secret = resp.hostSecret ?? "";
        if (secret) saveSecret(roomId, secret);
        writeStore("jam.recent", roomId);
        set({
          joining: false,
          me: resp.you ?? null,
          hostSecret: secret || null,
          recentRoom: roomId,
          hostOffline: false,
          error: null,
        });
        bindPlayerToRoom(resp.room, true);
        useMusicStore.getState().pushToast("Jam room " + roomId + " created", "success");
        return roomId;
      } catch (e) {
        const msg = errText(e);
        set({ joining: false, error: msg });
        useMusicStore.getState().pushToast(msg, "error");
        return null;
      }
    },

    joinRoom: async (roomIdRaw, name) => {
      const roomId = roomIdRaw.trim().toUpperCase();
      if (!roomId) {
        set({ error: "Enter a room code" });
        return false;
      }
      const clean = name.trim().slice(0, 32) || useMusicStore.getState().profile.name || "Guest";
      const secret = loadSecret(roomId);
      set({ joining: true, error: null });
      try {
        const resp = await emitAck<{
          ok?: boolean;
          you?: Member;
          room?: RoomSnapshot;
          hostSecret?: string;
          reclaimed?: boolean;
          error?: string;
        }>("join_room", { roomId, name: clean, hostSecret: secret ?? undefined });
        if (!resp?.ok || !resp.room) throw new Error(resp?.error ?? "Room not found");
        writeStore("jam.recent", roomId);
        set({
          joining: false,
          me: resp.you ?? null,
          hostSecret: resp.reclaimed ? secret : (secret ?? null),
          recentRoom: roomId,
          hostOffline: false,
          error: null,
        });
        bindPlayerToRoom(resp.room, true);
        useMusicStore
          .getState()
          .pushToast(resp.reclaimed ? "Reclaimed host controls" : "Joined room " + roomId, "success");
        return true;
      } catch (e) {
        const msg = errText(e);
        set({ joining: false, error: msg });
        useMusicStore.getState().pushToast(msg, "error");
        return false;
      }
    },

    leaveRoom: () => {
      const sock = getSocket();
      const hadRoom = !!get().room;
      set({ room: null, me: null, hostOffline: false, hostSecret: null, error: null, joining: false });
      useMusicStore.getState().clearJam();
      if (hadRoom) {
        try {
          sock.disconnect();
          sock.connect();
        } catch {
          /* ignore */
        }
        useMusicStore.getState().pushToast("Left the jam room", "info");
      }
    },

    addTrack: async (track, silent = false) => {
      if (!get().room) return false;
      try {
        const resp = await emitAck<{ ok?: boolean; error?: string }>("add_to_queue", { track });
        if (!resp?.ok) throw new Error(resp?.error ?? "Couldn't add to queue");
        if (!silent) useMusicStore.getState().pushToast("Added to jam queue", "success");
        return true;
      } catch (e) {
        const msg = errText(e);
        set({ error: msg });
        useMusicStore.getState().pushToast(msg, "error");
        return false;
      }
    },

    addTracks: async (tracks) => {
      if (!get().room) return;
      const list = tracks.slice(0, 25);
      let added = 0;
      for (const t of list) {
        const ok = await get().addTrack(t, true);
        if (ok) added += 1;
      }
      if (added > 0) useMusicStore.getState().pushToast("Added " + added + " tracks to jam queue", "success");
    },

    hostPlay: async () => {
      await ackAction("host_play", {});
    },
    hostPause: async () => {
      await ackAction("host_pause", {});
    },
    hostNext: async () => {
      await ackAction("host_next", {});
    },
    hostSeekMs: async (ms) => {
      const st = get();
      if (!st.room) return;
      const target = Math.max(0, Math.round(ms));
      useMusicStore.getState().seekLocal(target);
      set({
        room: {
          ...st.room,
          playingOffsetMs: target,
          positionMs: target,
          playingStartedAt: st.room.isPlaying ? Date.now() + st.clockOffsetMs : null,
        },
      });
      await ackAction("host_seek", { positionMs: target });
    },
    hostJump: async (trackId) => {
      await ackAction("host_jump", { trackId });
    },
    hostMove: async (trackId, direction) => {
      await ackAction("host_queue_move", { trackId, direction });
    },
    hostRemove: async (trackId) => {
      await ackAction("host_queue_remove", { trackId });
    },
    hostResync: async () => {
      const ok = await ackAction("host_resync", {});
      if (ok) useMusicStore.getState().pushToast("Everyone re-synced", "success");
    },

    renameMe: async (name) => {
      const clean = name.trim().slice(0, 32);
      if (!clean || !get().room) return;
      try {
        const resp = await emitAck<{ ok?: boolean; error?: string }>("rename", { name: clean });
        if (!resp?.ok) throw new Error(resp?.error ?? "Couldn't rename");
        set({ me: get().me ? { ...get().me!, name: clean } : get().me });
        useMusicStore.getState().updateProfile({ name: clean });
        useMusicStore.getState().pushToast("Name updated", "success");
      } catch (e) {
        useMusicStore.getState().pushToast(errText(e), "error");
      }
    },

    shareInvite: async () => {
      const room = get().room;
      if (!room) return;
      const url = jamUrl(room.id);
      const text = "Join my drifie jam · Room code " + room.id;
      const shared = await shareContent({ title: "drifie jam", text, url: url || undefined });
      if (!shared) {
        const ok = await copyText(text + (url ? " " + url : ""));
        useMusicStore.getState().pushToast(ok ? "Invite copied" : "Couldn't share invite", ok ? "success" : "error");
      }
    },

    clearError: () => set({ error: null }),
}));

export async function syncJamClock(): Promise<void> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const t0 = Date.now();
    const res = await fetch(apiBase() + "/api/health", { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { time?: number };
    const t1 = Date.now();
    if (typeof data?.time === "number") {
      useJamStore.setState({ clockOffsetMs: data.time - Math.round((t0 + t1) / 2) });
    }
  } catch {
    /* offline is fine */
  } finally {
    window.clearTimeout(timer);
  }
}

let listenersBound = false;

export function initJam(): void {
  if (typeof window === "undefined" || listenersBound) return;
  listenersBound = true;
  const sock = getSocket();

  sock.on("connect", () => {
    useJamStore.setState({ connection: "connected" });
    const st = useJamStore.getState();
    if (!st.room || !st.me) return;
    const roomId = st.room.id;
    const secret = st.hostSecret ?? loadSecret(roomId) ?? undefined;
    sock.emit(
      "join_room",
      { roomId, name: st.me.name, hostSecret: secret },
      (resp: any) => {
        if (resp?.ok && resp.room) {
          useJamStore.setState({
            me: resp.you ?? useJamStore.getState().me,
            hostSecret: resp.reclaimed ? (secret ?? null) : useJamStore.getState().hostSecret,
            error: null,
          });
          bindPlayerToRoom(resp.room as RoomSnapshot, true);
        } else if (useJamStore.getState().room?.id === roomId) {
          useJamStore.setState({ room: null, me: null, hostOffline: false, hostSecret: null, error: null });
          useMusicStore.getState().clearJam();
          useMusicStore.getState().pushToast("Room is no longer available", "error");
        }
      },
    );
  });

  sock.on("disconnect", () => {
    useJamStore.setState({ connection: "connecting" });
  });

  sock.on("connect_error", () => {
    useJamStore.setState({ connection: useJamStore.getState().room ? "connecting" : "offline" });
  });

  sock.on("room_state", (snap: RoomSnapshot) => {
    const cur = useJamStore.getState().room;
    if (!cur || !snap || snap.id !== cur.id) return;
    bindPlayerToRoom(snap, false);
  });

  sock.on("host_disconnected", ({ graceMs }: { graceMs?: number }) => {
    if (useJamStore.getState().room) useJamStore.setState({ hostOffline: true });
  });

  sock.on("jam_resync", () => {
    const st = useJamStore.getState();
    if (!st.room) return;
    const pos = roomPositionMs(st.room, st.clockOffsetMs);
    useMusicStore.getState().syncJam(st.room.isPlaying, pos, true);
  });

  sock.on("room_closed", ({ reason }: { reason?: string }) => {
    if (!useJamStore.getState().room) return;
    useJamStore.setState({ room: null, me: null, hostOffline: false, hostSecret: null });
    useMusicStore.getState().clearJam();
    useMusicStore.getState().pushToast(reason || "Room closed", "info");
  });

  useMusicStore.getState().setJamHook(jamEndedHook);
  window.setInterval(jamTick, 1500);
  window.setInterval(() => {
    if (useJamStore.getState().room) void syncJamClock();
  }, 45000);
  void syncJamClock();
}

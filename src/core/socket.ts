import { io, type Socket } from "socket.io-client";
import { apiBase } from "./config";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(apiBase(), {
      autoConnect: true,
      transports: ["polling", "websocket"],
      timeout: 60000,
      reconnection: true,
    });
  }
  return socket;
}

export function startKeepAlive(): () => void {
  if (typeof window === "undefined") return () => {};
  const ping = () => {
    if (document.visibilityState !== "visible") return;
    fetch(apiBase() + "/api/health").catch(() => {});
  };
  ping();
  const timer = window.setInterval(ping, 9 * 60 * 1000);
  const onVisible = () => {
    if (document.visibilityState === "visible") ping();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

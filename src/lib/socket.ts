import { io, type Socket } from "socket.io-client";
import { apiOrigin } from "./config";

let socket: Socket | null = null;

// While drifie is open, ping the server every 9 min so Render's free
// tier (sleeps after ~15 min idle) is already awake when Jam is used.
let keepAliveStarted = false;
export function startServerKeepAlive(): void {
  if (keepAliveStarted || typeof window === "undefined") return;
  keepAliveStarted = true;
  const ping = () => {
    if (document.visibilityState !== "visible") return;
    fetch(`${apiOrigin()}/api/health`).catch(() => {});
  };
  ping();
  window.setInterval(ping, 9 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") ping();
  });
}

export function getSocket(): Socket {
  if (!socket) {
    socket = io(apiOrigin(), {
      autoConnect: true,
      // Polling first: HTTP handshake sails through WebView mixed-
      // content rules, then upgrades to websocket when available.
      transports: ["polling", "websocket"],
      // Render free tier sleeps when idle; waking takes ~50 s.
      timeout: 60000,
    });
  }
  return socket;
}
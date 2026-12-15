import { io, type Socket } from "socket.io-client";
import { apiOrigin } from "./config";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(apiOrigin(), {
      autoConnect: true,
      // Polling first: HTTP handshake sails through WebView mixed-
      // content rules, then upgrades to websocket when available.
      transports: ["polling", "websocket"],
      timeout: 12000,
    });
  }
  return socket;
}
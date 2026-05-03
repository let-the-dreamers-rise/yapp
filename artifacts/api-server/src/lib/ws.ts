import type { Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { logger } from "./logger";

interface Client {
  socket: WebSocket;
  groupIds: Set<number>;
}

const clients = new Set<Client>();

export function setupWebSocket(server: Server): void {
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket) => {
    const client: Client = { socket, groupIds: new Set() };
    clients.add(client);
    socket.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "subscribe" && typeof msg.groupId === "number") {
          client.groupIds.add(msg.groupId);
        } else if (msg.type === "unsubscribe" && typeof msg.groupId === "number") {
          client.groupIds.delete(msg.groupId);
        }
      } catch (e) {
        logger.warn({ err: e }, "Bad WS message");
      }
    });
    socket.on("close", () => clients.delete(client));
    socket.on("error", () => clients.delete(client));
  });
  logger.info("WebSocket server attached at /ws");
}

export function broadcastToGroup(groupId: number, payload: unknown): void {
  const data = JSON.stringify({ groupId, ...(payload as object) });
  for (const c of clients) {
    if (c.groupIds.has(groupId) && c.socket.readyState === WebSocket.OPEN) {
      c.socket.send(data);
    }
  }
}

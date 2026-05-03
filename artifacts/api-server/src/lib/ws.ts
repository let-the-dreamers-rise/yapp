import type { Server, IncomingMessage } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { logger } from "./logger";
import { sessionMiddleware } from "./session";
import { isGroupHolder } from "./holder";

interface Client {
  socket: WebSocket;
  userId: number | undefined;
  groupIds: Set<number>;
}

const clients = new Set<Client>();

type SessionRequest = IncomingMessage & {
  session?: { userId?: number };
};

function loadSession(req: IncomingMessage): Promise<number | undefined> {
  return new Promise((resolve) => {
    const fakeRes = {
      getHeader() {},
      setHeader() {},
      writeHead() {},
      end() {},
      on() {},
    } as unknown as Parameters<typeof sessionMiddleware>[1];
    sessionMiddleware(req as Parameters<typeof sessionMiddleware>[0], fakeRes, () => {
      const sreq = req as SessionRequest;
      resolve(sreq.session?.userId);
    });
  });
}

export function setupWebSocket(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    if (req.url?.split("?")[0] !== "/ws") return;
    void loadSession(req).then((userId) => {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req, userId);
      });
    });
  });

  wss.on("connection", (socket: WebSocket, _req: IncomingMessage, userId?: number) => {
    const client: Client = { socket, userId, groupIds: new Set() };
    clients.add(client);
    socket.on("message", (raw) => {
      void (async () => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === "subscribe" && typeof msg.groupId === "number") {
            if (!client.userId) {
              socket.send(
                JSON.stringify({
                  type: "error",
                  groupId: msg.groupId,
                  error: "Not signed in",
                }),
              );
              return;
            }
            if (!(await isGroupHolder(msg.groupId, client.userId))) {
              socket.send(
                JSON.stringify({
                  type: "error",
                  groupId: msg.groupId,
                  error: "Not a holder",
                }),
              );
              return;
            }
            client.groupIds.add(msg.groupId);
          } else if (msg.type === "unsubscribe" && typeof msg.groupId === "number") {
            client.groupIds.delete(msg.groupId);
          }
        } catch (e) {
          logger.warn({ err: e }, "Bad WS message");
        }
      })();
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

export function broadcastToUser(userId: number, payload: unknown): void {
  const data = JSON.stringify(payload);
  for (const c of clients) {
    if (c.userId === userId && c.socket.readyState === WebSocket.OPEN) {
      c.socket.send(data);
    }
  }
}

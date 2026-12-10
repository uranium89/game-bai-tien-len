import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseClientMessage } from "./app/protocol.js";
import { RoomManager } from "./app/room-manager.js";
import { createHttpServer } from "./infra/http-server.js";
import { attachWebSocketServer } from "./infra/ws-server.js";

/**
 * Create and wire the full Tiến Lên Miền Nam application server.
 * @param {{ port?: number, host?: string, publicDir?: string, botDelayMs?: number }} [options]
 */
export function createAppServer(options = {}) {
  const defaultPublicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
  const publicDir = options.publicDir || defaultPublicDir;
  let manager = null;

  const httpServer = createHttpServer(publicDir, () => ({
    rooms: manager ? manager.rooms.size : 0,
    players: manager ? manager.players.size : 0,
  }));

  let ws = null;
  manager = new RoomManager({
    send: (connId, msg) => ws?.send(connId, msg),
    botDelayMs: options.botDelayMs ?? 650,
  });

  ws = attachWebSocketServer(httpServer, {
    onMessage: (connId, rawText) => {
      const parsed = parseClientMessage(rawText);
      if (!parsed.ok) {
        ws.send(connId, { type: "error", code: "BAD_MESSAGE", message: parsed.error });
        return;
      }
      manager.handleMessage(connId, parsed.value);
    },
    onClose: (connId) => {
      manager.handleDisconnect(connId);
    },
  });

  return {
    httpServer,
    ws,
    manager,
    start(port = Number(process.env.PORT || 3000), host = process.env.HOST || "127.0.0.1") {
      return new Promise((resolve) => {
        httpServer.listen(port, host, () => {
          const addr = httpServer.address();
          resolve(addr);
        });
      });
    },
    stop() {
      for (const room of manager.rooms.values()) {
        manager.clearBotTimer(room);
      }
      ws.closeAll();
      return new Promise((resolve) => {
        httpServer.close(() => resolve());
        httpServer.closeAllConnections?.();
      });
    },
  };
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const app = createAppServer();
  const addr = await app.start();
  console.log(`Tiến Lên Miền Nam server listening at http://${addr.address}:${addr.port}`);
}

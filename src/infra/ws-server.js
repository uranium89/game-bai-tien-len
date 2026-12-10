import { createHash, randomUUID } from "node:crypto";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const DEFAULT_MAX_PAYLOAD = 65536;

export const OPCODE = Object.freeze({
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xa,
});

/**
 * Compute RFC 6455 Sec-WebSocket-Accept header value.
 * @param {string} key
 */
export function computeAcceptKey(key) {
  return createHash("sha1").update(`${key}${WS_GUID}`).digest("base64");
}

/**
 * Encode a single unmasked server WebSocket frame.
 * @param {number} opcode
 * @param {Buffer} payload
 */
export function encodeFrame(opcode, payload = Buffer.alloc(0)) {
  const len = payload.length;
  const firstByte = 0x80 | (opcode & 0x0f);
  let header;
  if (len < 126) {
    header = Buffer.from([firstByte, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = firstByte;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = firstByte;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/**
 * Decode zero or more complete RFC 6455 frames from `buffer`.
 * @param {Buffer} buffer
 * @param {number} [maxPayloadBytes]
 */
export function decodeFrames(buffer, maxPayloadBytes = DEFAULT_MAX_PAYLOAD) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) {
        break;
      }
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) {
        break;
      }
      const bigLen = buffer.readBigUInt64BE(cursor);
      if (bigLen > BigInt(maxPayloadBytes)) {
        return { frames, remaining: Buffer.alloc(0), error: "PAYLOAD_TOO_LARGE" };
      }
      payloadLen = Number(bigLen);
      cursor += 8;
    }

    if (payloadLen > maxPayloadBytes) {
      return { frames, remaining: Buffer.alloc(0), error: "PAYLOAD_TOO_LARGE" };
    }

    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buffer.length) {
      break;
    }

    let payload;
    if (masked) {
      const mask = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
      payload = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i += 1) {
        payload[i] = buffer[cursor + i] ^ mask[i % 4];
      }
    } else {
      payload = Buffer.from(buffer.subarray(cursor, cursor + payloadLen));
    }

    offset = cursor + payloadLen;
    frames.push({ fin, opcode, payload });
  }

  return {
    frames,
    remaining: offset < buffer.length ? Buffer.from(buffer.subarray(offset)) : Buffer.alloc(0),
    error: null,
  };
}

/**
 * Attach a WebSocket upgrade handler onto an existing Node HTTP server.
 * @param {import("node:http").Server} httpServer
 * @param {{
 *   onConnect?: (connId: string) => void,
 *   onMessage: (connId: string, text: string) => void,
 *   onClose?: (connId: string) => void,
 *   maxPayloadBytes?: number,
 * }} handlers
 */
export function attachWebSocketServer(httpServer, handlers) {
  const maxPayloadBytes = handlers.maxPayloadBytes || DEFAULT_MAX_PAYLOAD;
  const sockets = new Map();

  function closeSocket(connId, code = 1000) {
    const socket = sockets.get(connId);
    if (!socket) {
      return;
    }
    sockets.delete(connId);
    if (!socket.destroyed) {
      const closeBody = Buffer.alloc(2);
      closeBody.writeUInt16BE(code, 0);
      socket.end(encodeFrame(OPCODE.CLOSE, closeBody));
    }
    handlers.onClose?.(connId);
  }

  httpServer.on("upgrade", (req, socket) => {
    const upgradeHeader = String(req.headers.upgrade || "").toLowerCase();
    const key = req.headers["sec-websocket-key"];
    if (req.method !== "GET" || upgradeHeader !== "websocket" || typeof key !== "string") {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const accept = computeAcceptKey(key);
    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${accept}`,
        "",
        "",
      ].join("\r\n"),
    );

    const connId = randomUUID();
    sockets.set(connId, socket);
    let buffer = Buffer.alloc(0);
    let fragments = [];
    let fragmentTotal = 0;

    handlers.onConnect?.(connId);

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      const { frames, remaining, error } = decodeFrames(buffer, maxPayloadBytes);
      buffer = remaining;
      if (error) {
        closeSocket(connId, 1009);
        return;
      }

      for (const frame of frames) {
        if (frame.opcode === OPCODE.CLOSE) {
          closeSocket(connId, 1000);
          return;
        }
        if (frame.opcode === OPCODE.PING) {
          if (!socket.destroyed) {
            socket.write(encodeFrame(OPCODE.PONG, frame.payload));
          }
          continue;
        }
        if (frame.opcode === OPCODE.PONG) {
          continue;
        }
        if (frame.opcode === OPCODE.TEXT || frame.opcode === OPCODE.CONTINUATION) {
          fragmentTotal += frame.payload.length;
          if (fragmentTotal > maxPayloadBytes) {
            closeSocket(connId, 1009);
            return;
          }
          fragments.push(frame.payload);
          if (frame.fin) {
            const fullText = Buffer.concat(fragments).toString("utf8");
            fragments = [];
            fragmentTotal = 0;
            handlers.onMessage(connId, fullText);
          }
        }
      }
    });

    socket.on("close", () => {
      if (sockets.has(connId)) {
        sockets.delete(connId);
        handlers.onClose?.(connId);
      }
    });

    socket.on("error", () => {
      if (sockets.has(connId)) {
        sockets.delete(connId);
        handlers.onClose?.(connId);
      }
    });
  });

  return {
    send(connId, obj) {
      const socket = sockets.get(connId);
      if (!socket || socket.destroyed) {
        return false;
      }
      const payload = Buffer.from(JSON.stringify(obj), "utf8");
      socket.write(encodeFrame(OPCODE.TEXT, payload));
      return true;
    },
    closeAll() {
      for (const connId of [...sockets.keys()]) {
        closeSocket(connId, 1001);
      }
    },
  };
}

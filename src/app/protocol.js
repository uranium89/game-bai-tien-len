/**
 * WebSocket wire protocol schema validation and normalization.
 */

const ROOM_CODE_RE = /^[A-Z0-9]{4,8}$/;
const CARD_ID_RE = /^(?:[3-9]|10|[JQKA2])[SCDH]$/;

function sanitizeText(value, maxLen) {
  if (typeof value !== "string") {
    return null;
  }
  // Strip ASCII control characters to prevent terminal/log injection.
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!cleaned || cleaned.length > maxLen) {
    return null;
  }
  return cleaned;
}

/**
 * Parse and validate an incoming raw JSON string from a WebSocket client.
 * Never throws; returns `{ ok: true, value }` or `{ ok: false, error }`.
 * @param {string} raw
 */
export function parseClientMessage(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 16384) {
    return { ok: false, error: "Message must be a non-empty JSON string under 16KB" };
  }

  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Malformed JSON" };
  }

  if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.type !== "string") {
    return { ok: false, error: "Message must be an object with a string type" };
  }

  switch (msg.type) {
    case "hello": {
      const name = sanitizeText(msg.name, 24);
      if (!name) {
        return { ok: false, error: "Display name must be 1-24 characters" };
      }
      const sessionToken =
        typeof msg.sessionToken === "string" && msg.sessionToken.length > 0 && msg.sessionToken.length <= 64
          ? msg.sessionToken
          : undefined;
      return { ok: true, value: { type: "hello", name, sessionToken } };
    }

    case "list_rooms":
      return { ok: true, value: { type: "list_rooms" } };

    case "create_room": {
      const roomName = msg.roomName === undefined ? undefined : sanitizeText(msg.roomName, 32);
      if (msg.roomName !== undefined && !roomName) {
        return { ok: false, error: "Room name must be 1-32 characters" };
      }
      const maxPlayers = msg.maxPlayers === undefined ? 4 : msg.maxPlayers;
      if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 4) {
        return { ok: false, error: "maxPlayers must be an integer between 2 and 4" };
      }
      return { ok: true, value: { type: "create_room", roomName, maxPlayers } };
    }

    case "join_room": {
      if (typeof msg.code !== "string") {
        return { ok: false, error: "Room code is required" };
      }
      const code = msg.code.trim().toUpperCase();
      if (!ROOM_CODE_RE.test(code)) {
        return { ok: false, error: "Room code must be 4-8 alphanumeric characters" };
      }
      return { ok: true, value: { type: "join_room", code } };
    }

    case "leave_room":
    case "add_bot":
    case "start_game":
    case "pass_turn":
    case "next_round":
      return { ok: true, value: { type: msg.type } };

    case "remove_bot": {
      const botId = sanitizeText(msg.botId, 48);
      if (!botId) {
        return { ok: false, error: "botId is required" };
      }
      return { ok: true, value: { type: "remove_bot", botId } };
    }

    case "play_cards": {
      if (!Array.isArray(msg.cardIds) || msg.cardIds.length === 0 || msg.cardIds.length > 13) {
        return { ok: false, error: "cardIds must be an array of 1-13 card IDs" };
      }
      const cardIds = [];
      for (const id of msg.cardIds) {
        if (typeof id !== "string" || !CARD_ID_RE.test(id.toUpperCase())) {
          return { ok: false, error: `Invalid cardId: ${String(id)}` };
        }
        cardIds.push(id.toUpperCase());
      }
      return { ok: true, value: { type: "play_cards", cardIds } };
    }

    case "chat": {
      const text = sanitizeText(msg.text, 200);
      if (!text) {
        return { ok: false, error: "Chat message must be 1-200 characters" };
      }
      return { ok: true, value: { type: "chat", text } };
    }

    default:
      return { ok: false, error: `Unsupported message type: ${msg.type}` };
  }
}

/**
 * Validate outbound server event shape for contract tests.
 * @param {unknown} event
 * @returns {boolean}
 */
export function validateServerEvent(event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    return false;
  }
  switch (event.type) {
    case "welcome":
      return (
        typeof event.playerId === "string" &&
        typeof event.sessionToken === "string" &&
        typeof event.name === "string" &&
        Array.isArray(event.rooms)
      );
    case "rooms_list":
      return Array.isArray(event.rooms);
    case "room_state":
      return (
        Boolean(event.state) &&
        typeof event.state.code === "string" &&
        Array.isArray(event.state.seats) &&
        Array.isArray(event.state.myHand)
      );
    case "error":
      return typeof event.code === "string" && typeof event.message === "string";
    case "chat_message":
      return (
        typeof event.senderId === "string" &&
        typeof event.senderName === "string" &&
        typeof event.text === "string" &&
        typeof event.timestamp === "number"
      );
    default:
      return false;
  }
}

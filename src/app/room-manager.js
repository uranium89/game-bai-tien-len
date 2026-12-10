import { randomUUID } from "node:crypto";
import { dealHands } from "../domain/cards.js";
import { isBomb } from "../domain/combos.js";
import { detectInstantWin, findOpeningLead, validatePlay, scoreRound } from "../domain/rules.js";
import { chooseBotMove } from "../domain/bot.js";

const BOT_NAMES = ["Bot Minh", "Bot Linh", "Bot Hùng", "Bot Trang"];
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Authoritative multiplayer room and session orchestrator.
 */
export class RoomManager {
  /**
   * @param {{
   *   send: (connId: string, msg: any) => void,
   *   scheduleTimer?: (fn: () => void, ms: number) => any,
   *   clearTimer?: (id: any) => void,
   *   botDelayMs?: number,
   *   rng?: () => number,
   * }} options
   */
  constructor({
    send,
    scheduleTimer = setTimeout,
    clearTimer = clearTimeout,
    botDelayMs = 650,
    rng = Math.random,
  }) {
    this.send = send;
    this.scheduleTimer = scheduleTimer;
    this.clearTimer = clearTimer;
    this.botDelayMs = botDelayMs;
    this.rng = rng;

    this.connections = new Map(); // connId -> playerId
    this.sessions = new Map(); // sessionToken -> playerId
    this.players = new Map(); // playerId -> { id, name, sessionToken, connId, roomCode }
    this.rooms = new Map(); // code -> Room
  }

  /**
   * Generate a unique 4-char room code.
   */
  generateRoomCode() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = "";
      for (let i = 0; i < 4; i += 1) {
        code += CODE_ALPHABET[Math.floor(this.rng() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    return randomUUID().slice(0, 6).toUpperCase();
  }

  sendError(connId, code, message) {
    this.send(connId, { type: "error", code, message });
  }

  getRoomSummaries() {
    const list = [];
    for (const room of this.rooms.values()) {
      list.push({
        code: room.code,
        name: room.name,
        phase: room.phase,
        playerCount: room.seats.length,
        maxPlayers: room.maxPlayers,
        roundNumber: room.roundNumber,
      });
    }
    return list;
  }

  broadcastLobby() {
    const rooms = this.getRoomSummaries();
    for (const player of this.players.values()) {
      if (player.connId && !player.roomCode) {
        this.send(player.connId, { type: "rooms_list", rooms });
      }
    }
  }

  projectRoomForPlayer(room, recipientId) {
    const recipientSeat = room.seats.find((s) => s.id === recipientId);
    return {
      code: room.code,
      name: room.name,
      hostId: room.hostId,
      myPlayerId: recipientId,
      phase: room.phase,
      maxPlayers: room.maxPlayers,
      roundNumber: room.roundNumber,
      tableCombo: room.tableCombo,
      lastPlayedBy: room.lastPlayedBy,
      currentTurnPlayerId: room.currentTurnPlayerId,
      mustIncludeCardId:
        room.currentTurnPlayerId === recipientId ? room.mustIncludeCardId : null,
      myHand: recipientSeat ? recipientSeat.hand : [],
      seats: room.seats.map((s, idx) => ({
        seatIndex: idx,
        id: s.id,
        name: s.name,
        isBot: s.isBot,
        connected: s.connected,
        cardCount: s.hand.length,
        passedThisTrick: s.passedThisTrick,
        score: s.score,
      })),
      eventLog: room.eventLog.slice(-16),
      roundSummary: room.roundSummary,
    };
  }

  broadcastRoom(room) {
    for (const seat of room.seats) {
      if (seat.isBot) {
        continue;
      }
      const player = this.players.get(seat.id);
      if (player && player.connId) {
        this.send(player.connId, {
          type: "room_state",
          state: this.projectRoomForPlayer(room, seat.id),
        });
      }
    }
  }

  appendEvent(room, type, text, key = null, params = null) {
    room.eventLog.push({ id: randomUUID().slice(0, 8), type, text, key, params, at: Date.now() });
    if (room.eventLog.length > 40) {
      room.eventLog.shift();
    }
  }

  clearBotTimer(room) {
    if (room.botTimerId !== null) {
      this.clearTimer(room.botTimerId);
      room.botTimerId = null;
    }
  }

  handleDisconnect(connId) {
    const playerId = this.connections.get(connId);
    if (!playerId) {
      return;
    }
    this.connections.delete(connId);
    const player = this.players.get(playerId);
    if (!player) {
      return;
    }
    if (player.connId === connId) {
      player.connId = null;
    }
    if (player.roomCode) {
      const room = this.rooms.get(player.roomCode);
      if (room) {
        const seat = room.seats.find((s) => s.id === player.id);
        if (seat) {
          seat.connected = false;
        }
        this.appendEvent(room, "system", `${player.name} disconnected.`, "log.disconnected", {
          name: player.name,
        });
        this.broadcastRoom(room);
      }
    }
  }

  /**
   * Dispatch a validated client message.
   * @param {string} connId
   * @param {any} msg
   */
  handleMessage(connId, msg) {
    if (msg.type === "hello") {
      this.handleHello(connId, msg);
      return;
    }

    const playerId = this.connections.get(connId);
    if (!playerId) {
      this.sendError(connId, "NOT_AUTHENTICATED", "Send hello with a display name first.");
      return;
    }
    const player = this.players.get(playerId);
    if (!player) {
      this.sendError(connId, "SESSION_MISSING", "Player session not found.");
      return;
    }

    switch (msg.type) {
      case "list_rooms":
        this.send(connId, { type: "rooms_list", rooms: this.getRoomSummaries() });
        return;
      case "create_room":
        this.handleCreateRoom(player, connId, msg);
        return;
      case "join_room":
        this.handleJoinRoom(player, connId, msg);
        return;
      case "leave_room":
        this.handleLeaveRoom(player, connId);
        return;
      case "add_bot":
        this.handleAddBot(player, connId);
        return;
      case "remove_bot":
        this.handleRemoveBot(player, connId, msg);
        return;
      case "start_game":
      case "next_round":
        this.handleStartRound(player, connId, msg.type === "next_round");
        return;
      case "play_cards":
        this.handlePlayCards(player, connId, msg.cardIds);
        return;
      case "pass_turn":
        this.handlePassTurn(player, connId);
        return;
      case "chat":
        this.handleChat(player, connId, msg.text);
        return;
      default:
        this.sendError(connId, "UNKNOWN_TYPE", `Unsupported command ${msg.type}`);
    }
  }

  handleHello(connId, msg) {
    if (msg.sessionToken && this.sessions.has(msg.sessionToken)) {
      const existingId = this.sessions.get(msg.sessionToken);
      const existing = this.players.get(existingId);
      if (existing) {
        if (existing.connId && existing.connId !== connId) {
          this.connections.delete(existing.connId);
        }
        existing.connId = connId;
        existing.name = msg.name;
        this.connections.set(connId, existing.id);

        this.send(connId, {
          type: "welcome",
          playerId: existing.id,
          sessionToken: existing.sessionToken,
          name: existing.name,
          rooms: this.getRoomSummaries(),
        });

        if (existing.roomCode) {
          const room = this.rooms.get(existing.roomCode);
          if (room) {
            const seat = room.seats.find((s) => s.id === existing.id);
            if (seat) {
              seat.connected = true;
              seat.name = existing.name;
            }
            this.appendEvent(room, "system", `${existing.name} reconnected.`, "log.reconnected", {
              name: existing.name,
            });
            this.broadcastRoom(room);
          } else {
            existing.roomCode = null;
          }
        }
        return;
      }
    }

    const playerId = `p_${randomUUID().slice(0, 8)}`;
    const sessionToken = randomUUID();
    const player = {
      id: playerId,
      name: msg.name,
      sessionToken,
      connId,
      roomCode: null,
    };
    this.players.set(playerId, player);
    this.sessions.set(sessionToken, playerId);
    this.connections.set(connId, playerId);

    this.send(connId, {
      type: "welcome",
      playerId,
      sessionToken,
      name: player.name,
      rooms: this.getRoomSummaries(),
    });
  }

  handleCreateRoom(player, connId, msg) {
    if (player.roomCode) {
      this.leaveCurrentRoom(player);
    }
    const code = this.generateRoomCode();
    const room = {
      code,
      name: msg.roomName || `Bàn ${code}`,
      hostId: player.id,
      maxPlayers: msg.maxPlayers || 4,
      phase: "LOBBY",
      roundNumber: 0,
      seats: [
        {
          id: player.id,
          name: player.name,
          isBot: false,
          connected: true,
          hand: [],
          passedThisTrick: false,
          score: 0,
        },
      ],
      tableCombo: null,
      lastPlayedBy: null,
      currentTurnPlayerId: null,
      mustIncludeCardId: null,
      lastRoundWinnerId: null,
      eventLog: [],
      roundSummary: null,
      botTimerId: null,
    };
    this.appendEvent(room, "system", `${player.name} created room ${code}.`, "log.created", {
      name: player.name,
      code,
    });
    this.rooms.set(code, room);
    player.roomCode = code;
    this.broadcastRoom(room);
    this.broadcastLobby();
  }

  handleJoinRoom(player, connId, msg) {
    const room = this.rooms.get(msg.code);
    if (!room) {
      this.sendError(connId, "ROOM_NOT_FOUND", `Room ${msg.code} does not exist.`);
      return;
    }
    if (player.roomCode === room.code) {
      this.broadcastRoom(room);
      return;
    }
    if (room.phase === "PLAYING") {
      this.sendError(connId, "GAME_IN_PROGRESS", "Cannot join while a round is in progress.");
      return;
    }
    if (room.seats.length >= room.maxPlayers) {
      this.sendError(connId, "ROOM_FULL", `Room ${room.code} is full.`);
      return;
    }

    if (player.roomCode) {
      this.leaveCurrentRoom(player);
    }

    room.seats.push({
      id: player.id,
      name: player.name,
      isBot: false,
      connected: true,
      hand: [],
      passedThisTrick: false,
      score: 0,
    });
    player.roomCode = room.code;
    this.appendEvent(room, "system", `${player.name} joined the table.`, "log.joined", {
      name: player.name,
    });
    this.broadcastRoom(room);
    this.broadcastLobby();
  }

  leaveCurrentRoom(player) {
    const room = this.rooms.get(player.roomCode);
    player.roomCode = null;
    if (!room) {
      return;
    }

    room.seats = room.seats.filter((s) => s.id !== player.id);
    const humanSeats = room.seats.filter((s) => !s.isBot);
    if (humanSeats.length === 0) {
      this.clearBotTimer(room);
      this.rooms.delete(room.code);
      this.broadcastLobby();
      return;
    }

    if (room.hostId === player.id) {
      room.hostId = humanSeats[0].id;
    }

    if (room.phase === "PLAYING") {
      this.clearBotTimer(room);
      room.phase = room.seats.length >= 2 ? "LOBBY" : "LOBBY";
      room.tableCombo = null;
      room.currentTurnPlayerId = null;
      room.mustIncludeCardId = null;
      for (const seat of room.seats) {
        seat.hand = [];
        seat.passedThisTrick = false;
      }
      this.appendEvent(
        room,
        "system",
        `${player.name} left mid-round; table reset to lobby.`,
        "log.leftReset",
        { name: player.name },
      );
    } else {
      this.appendEvent(room, "system", `${player.name} left the table.`, "log.left", {
        name: player.name,
      });
    }

    this.broadcastRoom(room);
    this.broadcastLobby();
  }

  handleLeaveRoom(player, connId) {
    if (!player.roomCode) {
      this.send(connId, { type: "rooms_list", rooms: this.getRoomSummaries() });
      return;
    }
    this.leaveCurrentRoom(player);
    this.send(connId, { type: "rooms_list", rooms: this.getRoomSummaries() });
  }

  requireHostRoom(player, connId) {
    if (!player.roomCode) {
      this.sendError(connId, "NOT_IN_ROOM", "Join a room first.");
      return null;
    }
    const room = this.rooms.get(player.roomCode);
    if (!room) {
      this.sendError(connId, "ROOM_NOT_FOUND", "Room no longer exists.");
      return null;
    }
    if (room.hostId !== player.id) {
      this.sendError(connId, "HOST_ONLY", "Only the room host can perform this action.");
      return null;
    }
    return room;
  }

  handleAddBot(player, connId) {
    const room = this.requireHostRoom(player, connId);
    if (!room) {
      return;
    }
    if (room.phase === "PLAYING") {
      this.sendError(connId, "GAME_IN_PROGRESS", "Cannot add bots during a round.");
      return;
    }
    if (room.seats.length >= room.maxPlayers) {
      this.sendError(connId, "ROOM_FULL", "Room is already full.");
      return;
    }

    const usedNames = new Set(room.seats.map((s) => s.name));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n)) || `Bot ${room.seats.length + 1}`;
    const botId = `bot_${randomUUID().slice(0, 6)}`;
    room.seats.push({
      id: botId,
      name: botName,
      isBot: true,
      connected: true,
      hand: [],
      passedThisTrick: false,
      score: 0,
    });
    this.appendEvent(room, "system", `${botName} joined as AI.`, "log.botAdded", {
      name: botName,
    });
    this.broadcastRoom(room);
    this.broadcastLobby();
  }

  handleRemoveBot(player, connId, msg) {
    const room = this.requireHostRoom(player, connId);
    if (!room) {
      return;
    }
    if (room.phase === "PLAYING") {
      this.sendError(connId, "GAME_IN_PROGRESS", "Cannot remove bots during a round.");
      return;
    }
    const target = room.seats.find((s) => s.id === msg.botId && s.isBot);
    if (!target) {
      this.sendError(connId, "BOT_NOT_FOUND", "Bot seat not found.");
      return;
    }
    room.seats = room.seats.filter((s) => s.id !== msg.botId);
    this.appendEvent(room, "system", `${target.name} removed.`, "log.botRemoved", {
      name: target.name,
    });
    this.broadcastRoom(room);
    this.broadcastLobby();
  }

  handleStartRound(player, connId, isNextRound) {
    const room = this.requireHostRoom(player, connId);
    if (!room) {
      return;
    }
    if (room.phase === "PLAYING") {
      this.sendError(connId, "ALREADY_PLAYING", "Round is already in progress.");
      return;
    }
    if (isNextRound && room.phase !== "ROUND_OVER") {
      this.sendError(connId, "INVALID_STATE", "Previous round has not finished.");
      return;
    }
    if (room.seats.length < 2) {
      this.sendError(connId, "NOT_ENOUGH_PLAYERS", "Need at least 2 players (or bots) to start.");
      return;
    }

    this.clearBotTimer(room);
    room.roundNumber += 1;
    room.tableCombo = null;
    room.lastPlayedBy = null;
    room.roundSummary = null;

    const hands = dealHands(room.seats.length, this.rng);
    room.seats.forEach((seat, idx) => {
      seat.hand = hands[idx];
      seat.passedThisTrick = false;
    });

    const isFirstRound = room.roundNumber === 1;
    const { leadPlayerId, mustIncludeCardId } = findOpeningLead(
      room.seats,
      isFirstRound ? null : room.lastRoundWinnerId,
    );

    // Check instant win ("Tới trắng") starting clockwise from opening leader
    const leadIndex = room.seats.findIndex((s) => s.id === leadPlayerId);
    for (let offset = 0; offset < room.seats.length; offset += 1) {
      const seat = room.seats[(leadIndex + offset) % room.seats.length];
      const reason = detectInstantWin(seat.hand, isFirstRound);
      if (reason) {
        this.finishRound(room, seat.id, reason);
        this.broadcastLobby();
        return;
      }
    }

    room.phase = "PLAYING";
    room.currentTurnPlayerId = leadPlayerId;
    room.mustIncludeCardId = mustIncludeCardId;
    const leader = room.seats.find((s) => s.id === leadPlayerId);
    this.appendEvent(
      room,
      "round",
      `Round ${room.roundNumber} started. ${leader.name} leads${mustIncludeCardId ? ` (must play ${mustIncludeCardId})` : ""}.`,
      "log.roundStarted",
      {
        round: room.roundNumber,
        name: leader.name,
        mustCard: mustIncludeCardId || "",
      },
    );

    this.broadcastRoom(room);
    this.broadcastLobby();
    this.maybeScheduleBotTurn(room);
  }

  finishRound(room, winnerId, instantWinReason) {
    this.clearBotTimer(room);
    const summary = scoreRound({ seats: room.seats, winnerId, instantWinReason });
    for (const entry of summary.entries) {
      const seat = room.seats.find((s) => s.id === entry.playerId);
      if (seat) {
        seat.score += entry.delta;
      }
    }
    room.phase = "ROUND_OVER";
    room.lastRoundWinnerId = winnerId;
    room.currentTurnPlayerId = null;
    room.mustIncludeCardId = null;
    room.roundSummary = summary;

    const winnerSeat = room.seats.find((s) => s.id === winnerId);
    const reasonLabel = instantWinReason ? ` (Tới trắng: ${instantWinReason})` : "";
    this.appendEvent(room, "win", `${winnerSeat.name} won Round ${room.roundNumber}${reasonLabel}!`, "log.roundWon", {
      name: winnerSeat.name,
      round: room.roundNumber,
      reason: instantWinReason || "",
    });
    this.broadcastRoom(room);
  }

  findNextActiveSeatId(room, fromPlayerId) {
    const idx = room.seats.findIndex((s) => s.id === fromPlayerId);
    for (let offset = 1; offset <= room.seats.length; offset += 1) {
      const candidate = room.seats[(idx + offset) % room.seats.length];
      if (!candidate.passedThisTrick) {
        return candidate.id;
      }
    }
    return fromPlayerId;
  }

  handlePlayCards(player, connId, cardIds) {
    const room = this.rooms.get(player.roomCode);
    if (!room || room.phase !== "PLAYING") {
      this.sendError(connId, "NOT_PLAYING", "No active round.");
      return;
    }
    if (room.currentTurnPlayerId !== player.id) {
      this.sendError(connId, "NOT_YOUR_TURN", "Wait for your turn.");
      return;
    }
    const seat = room.seats.find((s) => s.id === player.id);
    const result = this.executePlay(room, seat, cardIds);
    if (!result.ok) {
      this.sendError(connId, result.code, result.message);
    }
  }

  executePlay(room, seat, cardIds) {
    const check = validatePlay({
      hand: seat.hand,
      cardIds,
      tableCombo: room.tableCombo,
      mustIncludeCardId: room.mustIncludeCardId,
    });
    if (!check.ok) {
      return check;
    }

    const playedSet = new Set(check.combo.cards.map((c) => c.id));
    seat.hand = seat.hand.filter((c) => !playedSet.has(c.id));

    const prevCombo = room.tableCombo;
    const prevPlayerId = room.lastPlayedBy;
    if (prevCombo && isBomb(check.combo)) {
      const victim = room.seats.find((s) => s.id === prevPlayerId);
      const isChopTarget = prevCombo.maxRank === 12 || isBomb(prevCombo);
      if (victim && isChopTarget) {
        const chopBonus = prevCombo.type === "SINGLE" ? 4 : 6;
        seat.score += chopBonus;
        victim.score -= chopBonus;
        this.appendEvent(
          room,
          "chop",
          `CHẶT! ${seat.name} chopped ${victim.name} (+${chopBonus} pts)!`,
          "log.chop",
          { winner: seat.name, victim: victim.name, bonus: chopBonus },
        );
      }
    }

    room.tableCombo = check.combo;
    room.lastPlayedBy = seat.id;
    room.mustIncludeCardId = null;

    const cardLabel = check.combo.cards.map((c) => c.id).join(" ");
    this.appendEvent(room, "play", `${seat.name} played ${cardLabel}.`, "log.played", {
      name: seat.name,
      cards: cardLabel,
    });

    if (seat.hand.length === 0) {
      this.finishRound(room, seat.id, null);
      this.broadcastLobby();
      return { ok: true };
    }

    room.currentTurnPlayerId = this.findNextActiveSeatId(room, seat.id);
    this.broadcastRoom(room);
    this.maybeScheduleBotTurn(room);
    return { ok: true };
  }

  handlePassTurn(player, connId) {
    const room = this.rooms.get(player.roomCode);
    if (!room || room.phase !== "PLAYING") {
      this.sendError(connId, "NOT_PLAYING", "No active round.");
      return;
    }
    if (room.currentTurnPlayerId !== player.id) {
      this.sendError(connId, "NOT_YOUR_TURN", "Wait for your turn.");
      return;
    }
    if (!room.tableCombo) {
      this.sendError(connId, "CANNOT_PASS_LEAD", "You lead this trick and must play cards.");
      return;
    }
    const seat = room.seats.find((s) => s.id === player.id);
    this.executePass(room, seat);
  }

  executePass(room, seat) {
    seat.passedThisTrick = true;
    this.appendEvent(room, "pass", `${seat.name} passed.`, "log.passed", { name: seat.name });

    const nextId = this.findNextActiveSeatId(room, seat.id);
    if (nextId === room.lastPlayedBy) {
      // Everyone else passed; trick resets and lastPlayedBy leads fresh.
      room.tableCombo = null;
      room.lastPlayedBy = null;
      for (const s of room.seats) {
        s.passedThisTrick = false;
      }
      room.currentTurnPlayerId = nextId;
      const leader = room.seats.find((s) => s.id === nextId);
      this.appendEvent(room, "trick", `Trick won by ${leader.name}. New trick!`, "log.trickWon", {
        name: leader.name,
      });
    } else {
      room.currentTurnPlayerId = nextId;
    }

    this.broadcastRoom(room);
    this.maybeScheduleBotTurn(room);
  }

  maybeScheduleBotTurn(room) {
    if (room.phase !== "PLAYING" || !room.currentTurnPlayerId) {
      return;
    }
    const currentSeat = room.seats.find((s) => s.id === room.currentTurnPlayerId);
    if (!currentSeat || !currentSeat.isBot) {
      return;
    }
    this.clearBotTimer(room);
    room.botTimerId = this.scheduleTimer(() => {
      room.botTimerId = null;
      if (room.phase !== "PLAYING" || room.currentTurnPlayerId !== currentSeat.id) {
        return;
      }
      const move = chooseBotMove({
        hand: currentSeat.hand,
        tableCombo: room.tableCombo,
        mustIncludeCardId: room.mustIncludeCardId,
      });
      if (move.action === "play") {
        this.executePlay(room, currentSeat, move.cardIds);
      } else {
        this.executePass(room, currentSeat);
      }
    }, this.botDelayMs);
  }

  handleChat(player, connId, text) {
    if (!player.roomCode) {
      this.sendError(connId, "NOT_IN_ROOM", "Join a room to chat.");
      return;
    }
    const room = this.rooms.get(player.roomCode);
    if (!room) {
      return;
    }
    const msg = {
      type: "chat_message",
      senderId: player.id,
      senderName: player.name,
      text,
      timestamp: Date.now(),
    };
    for (const seat of room.seats) {
      if (seat.isBot) {
        continue;
      }
      const p = this.players.get(seat.id);
      if (p && p.connId) {
        this.send(p.connId, msg);
      }
    }
  }
}

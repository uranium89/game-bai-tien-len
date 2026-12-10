import { createCardElement } from "./card-view.js";
import {
  DEFAULT_LANG,
  t,
  formatComboLabel,
  formatInstantReason,
  translateServerError,
  translateLogEntry,
} from "./i18n.js";
import { GameSocketClient } from "./ws-client.js";

const STORAGE_NAME_KEY = "tienlen_player_name";
const STORAGE_TOKEN_KEY = "tienlen_session_token";
const STORAGE_LANG_KEY = "tienlen_lang";

const savedLang = localStorage.getItem(STORAGE_LANG_KEY);
const initialLang = savedLang === "en" || savedLang === "vi" ? savedLang : DEFAULT_LANG;

const state = {
  lang: initialLang,
  connected: false,
  playerId: null,
  playerName: sessionStorage.getItem(STORAGE_NAME_KEY) || t(initialLang, "defaultPlayerName"),
  sessionToken: sessionStorage.getItem(STORAGE_TOKEN_KEY) || "",
  rooms: [],
  room: null,
  selectedIds: new Set(),
  chatEntries: [],
  modalDismissedRound: null,
};

const el = {
  connBadge: document.getElementById("conn-badge"),
  playerBadge: document.getElementById("player-badge"),
  btnLeaveRoom: document.getElementById("btn-leave-room"),
  btnLangVi: document.getElementById("btn-lang-vi"),
  btnLangEn: document.getElementById("btn-lang-en"),
  toast: document.getElementById("toast-banner"),
  lobbyView: document.getElementById("lobby-view"),
  tableView: document.getElementById("table-view"),
  nameForm: document.getElementById("name-form"),
  nameInput: document.getElementById("player-name-input"),
  createRoomForm: document.getElementById("create-room-form"),
  roomNameInput: document.getElementById("room-name-input"),
  maxPlayersSelect: document.getElementById("max-players-select"),
  joinCodeForm: document.getElementById("join-code-form"),
  roomCodeInput: document.getElementById("room-code-input"),
  btnRefreshRooms: document.getElementById("btn-refresh-rooms"),
  roomsList: document.getElementById("rooms-list"),
  roomTitle: document.getElementById("room-title"),
  roomCodePill: document.getElementById("room-code-pill"),
  roundPill: document.getElementById("round-pill"),
  btnAddBot: document.getElementById("btn-add-bot"),
  btnStartGame: document.getElementById("btn-start-game"),
  opponentsRow: document.getElementById("opponents-row"),
  turnBanner: document.getElementById("turn-banner"),
  trickCards: document.getElementById("trick-cards"),
  trickMeta: document.getElementById("trick-meta"),
  mySeatName: document.getElementById("my-seat-name"),
  myScorePill: document.getElementById("my-score-pill"),
  myStatusPill: document.getElementById("my-status-pill"),
  selectionPreview: document.getElementById("selection-preview"),
  myHand: document.getElementById("my-hand"),
  btnPlay: document.getElementById("btn-play"),
  btnPass: document.getElementById("btn-pass"),
  btnClear: document.getElementById("btn-clear"),
  eventLog: document.getElementById("event-log"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  roundModal: document.getElementById("round-modal"),
  roundModalTitle: document.getElementById("round-modal-title"),
  roundModalSubtitle: document.getElementById("round-modal-subtitle"),
  roundScoreBody: document.getElementById("round-score-body"),
  btnNextRound: document.getElementById("btn-next-round"),
  btnCloseModal: document.getElementById("btn-close-modal"),
};

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 4000);
}

function applyStaticTranslations() {
  document.documentElement.lang = state.lang;
  document.title = t(state.lang, "pageTitle");

  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(state.lang, node.dataset.i18n);
  }
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) {
    node.setAttribute("placeholder", t(state.lang, node.dataset.i18nPlaceholder));
  }

  el.btnLangVi.classList.toggle("active", state.lang === "vi");
  el.btnLangEn.classList.toggle("active", state.lang === "en");
}

function setLanguage(lang) {
  if (lang !== "vi" && lang !== "en") {
    return;
  }
  const prevDefault = t(state.lang, "defaultPlayerName");
  state.lang = lang;
  localStorage.setItem(STORAGE_LANG_KEY, lang);
  if (!state.playerId || state.playerName === prevDefault) {
    state.playerName = t(lang, "defaultPlayerName");
  }
  renderAll();
}

const socket = new GameSocketClient({
  onOpen: () => {
    state.connected = true;
    renderHeader();
    socket.send({
      type: "hello",
      name: state.playerName,
      sessionToken: state.sessionToken || undefined,
    });
  },
  onClose: () => {
    state.connected = false;
    renderHeader();
  },
  onMessage: (msg) => handleServerMessage(msg),
});

function handleServerMessage(msg) {
  switch (msg.type) {
    case "welcome":
      state.playerId = msg.playerId;
      state.playerName = msg.name;
      state.sessionToken = msg.sessionToken;
      state.rooms = msg.rooms || [];
      sessionStorage.setItem(STORAGE_NAME_KEY, msg.name);
      sessionStorage.setItem(STORAGE_TOKEN_KEY, msg.sessionToken);
      renderAll();
      break;

    case "rooms_list":
      state.rooms = msg.rooms || [];
      state.room = null;
      state.selectedIds.clear();
      renderAll();
      break;

    case "room_state": {
      state.room = msg.state;
      const validIds = new Set(state.room.myHand.map((c) => c.id));
      for (const id of [...state.selectedIds]) {
        if (!validIds.has(id)) {
          state.selectedIds.delete(id);
        }
      }
      if (state.room.phase !== "ROUND_OVER") {
        state.modalDismissedRound = null;
      }
      renderAll();
      break;
    }

    case "chat_message":
      state.chatEntries.push({
        id: `${msg.timestamp}-${msg.senderId}`,
        type: "chat",
        text: `${msg.senderName}: ${msg.text}`,
      });
      if (state.chatEntries.length > 30) {
        state.chatEntries.shift();
      }
      renderLog();
      break;

    case "error":
      showToast(translateServerError(msg, state.lang));
      break;

    default:
      break;
  }
}

function renderHeader() {
  el.connBadge.textContent = state.connected
    ? t(state.lang, "connected")
    : t(state.lang, state.playerId ? "reconnecting" : "connecting");
  el.connBadge.className = `pill ${state.connected ? "pill-ok" : "pill-muted"}`;

  if (state.playerId) {
    el.playerBadge.textContent = state.playerName;
    el.playerBadge.classList.remove("hidden");
  } else {
    el.playerBadge.classList.add("hidden");
  }

  el.btnLeaveRoom.classList.toggle("hidden", !state.room);
}

function formatPhase(phase) {
  if (phase === "PLAYING") return t(state.lang, "phasePlaying");
  if (phase === "ROUND_OVER") return t(state.lang, "phaseRoundOver");
  return t(state.lang, "phaseLobby");
}

function renderLobby() {
  el.nameInput.value = state.playerName;
  el.roomsList.replaceChildren();

  if (state.rooms.length === 0) {
    const empty = document.createElement("p");
    empty.className = "subtitle";
    empty.textContent = t(state.lang, "noRoomsText");
    el.roomsList.appendChild(empty);
    return;
  }

  for (const room of state.rooms) {
    const item = document.createElement("div");
    item.className = "room-item";

    const info = document.createElement("div");
    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.textContent = `${room.name} (${room.code})`;
    const sub = document.createElement("div");
    sub.className = "subtitle";
    sub.textContent = t(state.lang, "seatCount", {
      count: room.playerCount,
      max: room.maxPlayers,
      phase: formatPhase(room.phase),
    });
    info.append(title, sub);

    const joinBtn = document.createElement("button");
    joinBtn.type = "button";
    joinBtn.className = "btn btn-primary";
    joinBtn.textContent = room.phase === "PLAYING" ? t(state.lang, "inGameBtn") : t(state.lang, "joinBtn");
    joinBtn.disabled = room.phase === "PLAYING" || room.playerCount >= room.maxPlayers;
    joinBtn.addEventListener("click", () => {
      socket.send({ type: "join_room", code: room.code });
    });

    item.append(info, joinBtn);
    el.roomsList.appendChild(item);
  }
}

function renderTable() {
  const room = state.room;
  if (!room) {
    return;
  }

  const isHost = room.hostId === room.myPlayerId;
  const isMyTurn = room.phase === "PLAYING" && room.currentTurnPlayerId === room.myPlayerId;
  const mySeat = room.seats.find((s) => s.id === room.myPlayerId);

  el.roomTitle.textContent = room.name;
  el.roomCodePill.textContent = t(state.lang, "roomCodeBadge", { code: room.code });
  el.roundPill.textContent =
    room.roundNumber > 0
      ? t(state.lang, "roundBadge", { round: room.roundNumber })
      : t(state.lang, "lobbyBadge");

  const canModifyLobby = isHost && room.phase !== "PLAYING";
  el.btnAddBot.classList.toggle("hidden", !(canModifyLobby && room.seats.length < room.maxPlayers));
  el.btnStartGame.classList.toggle("hidden", !(canModifyLobby && room.seats.length >= 2));
  el.btnStartGame.textContent =
    room.phase === "ROUND_OVER" ? t(state.lang, "startNextRoundBtn") : t(state.lang, "startMatchBtn");

  const myIdx = room.seats.findIndex((s) => s.id === room.myPlayerId);
  const orderedOpponents = [];
  for (let offset = 1; offset < room.seats.length; offset += 1) {
    orderedOpponents.push(room.seats[(myIdx + offset) % room.seats.length]);
  }

  el.opponentsRow.replaceChildren();
  for (const seat of orderedOpponents) {
    const card = document.createElement("div");
    const isTurn = room.phase === "PLAYING" && room.currentTurnPlayerId === seat.id;
    card.className = `seat-card${isTurn ? " active-turn" : ""}${seat.passedThisTrick ? " passed" : ""}`;

    const top = document.createElement("div");
    top.className = "seat-top";
    const nameEl = document.createElement("span");
    nameEl.className = "seat-name";
    nameEl.textContent = `${seat.name}${seat.id === room.hostId ? " ★" : ""}`;

    const badge = document.createElement("span");
    if (seat.passedThisTrick) {
      badge.className = "pill pill-danger";
      badge.textContent = t(state.lang, "passedBadge");
    } else if (isTurn) {
      badge.className = "pill pill-gold";
      badge.textContent = t(state.lang, "turnBadge");
    } else if (seat.isBot) {
      badge.className = "pill pill-muted";
      badge.textContent = t(state.lang, "botBadge");
    } else {
      badge.className = `pill ${seat.connected ? "pill-ok" : "pill-muted"}`;
      badge.textContent = seat.connected ? t(state.lang, "onlineBadge") : t(state.lang, "offlineBadge");
    }
    top.append(nameEl, badge);

    const meta = document.createElement("div");
    meta.className = "seat-meta";
    const cardsLeft = document.createElement("span");
    cardsLeft.textContent = t(state.lang, "cardsCount", { count: seat.cardCount });
    const score = document.createElement("span");
    score.textContent = t(state.lang, "scoreLabel", { score: seat.score });
    meta.append(cardsLeft, score);

    card.append(top, meta);

    if (canModifyLobby && seat.isBot) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn btn-ghost";
      removeBtn.textContent = t(state.lang, "removeBotBtn");
      removeBtn.addEventListener("click", () => {
        socket.send({ type: "remove_bot", botId: seat.id });
      });
      card.appendChild(removeBtn);
    }

    el.opponentsRow.appendChild(card);
  }

  if (room.phase === "LOBBY") {
    el.turnBanner.textContent =
      room.seats.length < 2
        ? t(state.lang, "waitingLobbyMore")
        : isHost
          ? t(state.lang, "waitingLobbyHost")
          : t(state.lang, "waitingLobbyGuest");
  } else if (room.phase === "PLAYING") {
    const activeSeat = room.seats.find((s) => s.id === room.currentTurnPlayerId);
    if (isMyTurn) {
      el.turnBanner.textContent = room.mustIncludeCardId
        ? t(state.lang, "yourTurnMustInclude", { card: room.mustIncludeCardId })
        : room.tableCombo
          ? t(state.lang, "yourTurnBeatOrPass")
          : t(state.lang, "yourTurnLead");
    } else {
      el.turnBanner.textContent = activeSeat
        ? t(state.lang, "waitingForPlayer", { name: activeSeat.name })
        : t(state.lang, "playingGeneric");
    }
  } else {
    el.turnBanner.textContent = t(state.lang, "roundComplete");
  }

  el.trickCards.replaceChildren();
  if (room.tableCombo) {
    for (const c of room.tableCombo.cards) {
      el.trickCards.appendChild(createCardElement(c));
    }
    const lastSeat = room.seats.find((s) => s.id === room.lastPlayedBy);
    el.trickMeta.textContent = t(state.lang, "playedBy", {
      combo: formatComboLabel(room.tableCombo, state.lang),
      name: lastSeat ? lastSeat.name : t(state.lang, "defaultPlayerName"),
    });
  } else {
    el.trickMeta.textContent = room.phase === "PLAYING" ? t(state.lang, "tableOpenHint") : "";
  }

  el.mySeatName.textContent = mySeat
    ? `${mySeat.name}${isHost ? t(state.lang, "hostSuffix") : ""}`
    : state.playerName;
  el.myScorePill.textContent = t(state.lang, "scoreLabel", { score: mySeat ? mySeat.score : 0 });
  if (mySeat && mySeat.passedThisTrick) {
    el.myStatusPill.textContent = t(state.lang, "passedThisTrick");
    el.myStatusPill.className = "pill pill-danger";
  } else if (isMyTurn) {
    el.myStatusPill.textContent = t(state.lang, "yourTurnBadge");
    el.myStatusPill.className = "pill pill-gold";
  } else {
    el.myStatusPill.className = "pill hidden";
  }

  el.myHand.replaceChildren();
  for (const card of room.myHand) {
    el.myHand.appendChild(
      createCardElement(card, {
        interactive: room.phase === "PLAYING",
        selected: state.selectedIds.has(card.id),
        onToggle: (cardId) => {
          if (state.selectedIds.has(cardId)) {
            state.selectedIds.delete(cardId);
          } else {
            state.selectedIds.add(cardId);
          }
          renderHandAndActions();
        },
      }),
    );
  }

  renderHandAndActions();
  renderLog();
  renderRoundModal();
}

function renderHandAndActions() {
  const room = state.room;
  if (!room) {
    return;
  }
  const isMyTurn = room.phase === "PLAYING" && room.currentTurnPlayerId === room.myPlayerId;
  const count = state.selectedIds.size;

  el.selectionPreview.textContent =
    count === 0
      ? t(state.lang, "clickToSelect")
      : t(state.lang, "selectedCount", { count, cards: [...state.selectedIds].join(" ") });

  el.btnPlay.disabled = !isMyTurn || count === 0;
  el.btnPass.disabled = !isMyTurn || !room.tableCombo;
  el.btnClear.disabled = count === 0;

  for (const node of el.myHand.children) {
    const id = node.dataset.cardId;
    const isSel = state.selectedIds.has(id);
    node.classList.toggle("selected", isSel);
    node.setAttribute("aria-pressed", String(isSel));
  }
}

function renderLog() {
  const room = state.room;
  if (!room) {
    return;
  }
  const combined = [...room.eventLog, ...state.chatEntries].slice(-24);
  el.eventLog.replaceChildren();
  for (const entry of combined) {
    const div = document.createElement("div");
    div.className = `log-entry ${entry.type || "system"}`;
    div.textContent = entry.type === "chat" ? entry.text : translateLogEntry(entry, state.lang);
    el.eventLog.appendChild(div);
  }
  el.eventLog.scrollTop = el.eventLog.scrollHeight;
}

function renderRoundModal() {
  const room = state.room;
  if (!room || room.phase !== "ROUND_OVER" || !room.roundSummary || state.modalDismissedRound === room.roundNumber) {
    el.roundModal.classList.add("hidden");
    return;
  }

  const summary = room.roundSummary;
  const winnerSeat = room.seats.find((s) => s.id === summary.winnerId);
  el.roundModalTitle.textContent = t(state.lang, "modalTitleWon", {
    name: winnerSeat ? winnerSeat.name : t(state.lang, "defaultPlayerName"),
    round: room.roundNumber,
  });
  el.roundModalSubtitle.textContent = summary.instantWinReason
    ? t(state.lang, "modalSubtitleInstant", {
        reason: formatInstantReason(summary.instantWinReason, state.lang),
      })
    : t(state.lang, "modalSubtitleNormal");

  el.roundScoreBody.replaceChildren();
  for (const row of summary.entries) {
    const tr = document.createElement("tr");
    const totalSeat = room.seats.find((s) => s.id === row.playerId);

    const tdName = document.createElement("td");
    tdName.textContent = row.name;

    const tdLeft = document.createElement("td");
    tdLeft.textContent = String(row.remainingCards);

    const tdPen = document.createElement("td");
    const flags = [];
    if (row.cong) flags.push(t(state.lang, "penaltyCong"));
    if (row.burntTwos > 0) flags.push(t(state.lang, "penaltyTwos", { count: row.burntTwos }));
    if (row.burntBombs > 0) flags.push(t(state.lang, "penaltyBombs", { count: row.burntBombs }));
    tdPen.textContent = flags.length ? flags.join(", ") : "-";

    const tdDelta = document.createElement("td");
    tdDelta.textContent = row.delta >= 0 ? `+${row.delta}` : String(row.delta);

    const tdTotal = document.createElement("td");
    tdTotal.textContent = String(totalSeat ? totalSeat.score : row.delta);

    tr.append(tdName, tdLeft, tdPen, tdDelta, tdTotal);
    el.roundScoreBody.appendChild(tr);
  }

  const isHost = room.hostId === room.myPlayerId;
  el.btnNextRound.classList.toggle("hidden", !isHost);
  el.roundModal.classList.remove("hidden");
}

function renderAll() {
  applyStaticTranslations();
  renderHeader();
  const inRoom = Boolean(state.room);
  el.lobbyView.classList.toggle("hidden", inRoom);
  el.tableView.classList.toggle("hidden", !inRoom);
  if (inRoom) {
    renderTable();
  } else {
    el.roundModal.classList.add("hidden");
    renderLobby();
  }
}

el.btnLangVi.addEventListener("click", () => setLanguage("vi"));
el.btnLangEn.addEventListener("click", () => setLanguage("en"));

el.nameForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const nextName = el.nameInput.value.trim();
  if (!nextName) return;
  state.playerName = nextName;
  sessionStorage.setItem(STORAGE_NAME_KEY, nextName);
  socket.send({
    type: "hello",
    name: nextName,
    sessionToken: state.sessionToken || undefined,
  });
});

el.createRoomForm.addEventListener("submit", (e) => {
  e.preventDefault();
  socket.send({
    type: "create_room",
    roomName: el.roomNameInput.value.trim() || undefined,
    maxPlayers: Number(el.maxPlayersSelect.value),
  });
});

el.joinCodeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const code = el.roomCodeInput.value.trim().toUpperCase();
  if (!code) return;
  socket.send({ type: "join_room", code });
});

el.btnRefreshRooms.addEventListener("click", () => socket.send({ type: "list_rooms" }));
el.btnLeaveRoom.addEventListener("click", () => socket.send({ type: "leave_room" }));
el.btnAddBot.addEventListener("click", () => socket.send({ type: "add_bot" }));
el.btnStartGame.addEventListener("click", () => {
  const isNext = state.room && state.room.phase === "ROUND_OVER";
  socket.send({ type: isNext ? "next_round" : "start_game" });
});

el.btnPlay.addEventListener("click", () => {
  if (state.selectedIds.size === 0) return;
  socket.send({ type: "play_cards", cardIds: [...state.selectedIds] });
});

el.btnPass.addEventListener("click", () => socket.send({ type: "pass_turn" }));
el.btnClear.addEventListener("click", () => {
  state.selectedIds.clear();
  renderHandAndActions();
});

el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  socket.send({ type: "chat", text });
  el.chatInput.value = "";
});

el.btnNextRound.addEventListener("click", () => socket.send({ type: "next_round" }));
el.btnCloseModal.addEventListener("click", () => {
  if (state.room) {
    state.modalDismissedRound = state.room.roundNumber;
  }
  el.roundModal.classList.add("hidden");
});

socket.connect();
renderAll();

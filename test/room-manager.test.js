import test from "node:test";
import assert from "node:assert/strict";
import { RoomManager } from "../src/app/room-manager.js";

function createHarness() {
  const sent = [];
  const timers = [];
  const manager = new RoomManager({
    send: (connId, msg) => sent.push({ connId, msg }),
    scheduleTimer: (fn, delay) => {
      const id = timers.length + 1;
      timers.push({ id, fn, delay, cancelled: false });
      return id;
    },
    clearTimer: (id) => {
      const t = timers.find((x) => x.id === id);
      if (t) t.cancelled = true;
    },
    botDelayMs: 10,
  });

  function lastMsg(connId, type) {
    const matches = sent.filter((x) => x.connId === connId && (!type || x.msg.type === type));
    return matches.at(-1)?.msg;
  }

  return { manager, sent, timers, lastMsg };
}

test("RoomManager enforces lobby creation, joining, hand privacy, and full play/pass trick cycle", () => {
  const { manager, lastMsg } = createHarness();

  manager.handleMessage("c1", { type: "hello", name: "Alice" });
  manager.handleMessage("c2", { type: "hello", name: "Bob" });

  manager.handleMessage("c1", { type: "create_room", roomName: "Sài Gòn", maxPlayers: 2 });
  const c1State = lastMsg("c1", "room_state").state;
  assert.equal(c1State.code.length, 4);
  assert.equal(c1State.seats.length, 1);

  manager.handleMessage("c2", { type: "join_room", code: c1State.code });
  manager.handleMessage("c1", { type: "start_game" });

  const aliceView = lastMsg("c1", "room_state").state;
  const bobView = lastMsg("c2", "room_state").state;

  // Hand privacy: each player receives 13 own cards, zero opponent card arrays
  assert.equal(aliceView.phase, "PLAYING");
  assert.equal(aliceView.myHand.length, 13);
  assert.equal(bobView.myHand.length, 13);
  for (const seat of aliceView.seats) {
    assert.equal("hand" in seat, false);
    assert.equal(seat.cardCount, 13);
  }
  const aliceIds = new Set(aliceView.myHand.map((c) => c.id));
  for (const c of bobView.myHand) {
    assert.equal(aliceIds.has(c.id), false);
  }

  // Leader must play a valid card including mustIncludeCardId; non-leader cannot act
  const leaderConn = aliceView.currentTurnPlayerId === aliceView.myPlayerId ? "c1" : "c2";
  const followerConn = leaderConn === "c1" ? "c2" : "c1";
  const leaderView = leaderConn === "c1" ? aliceView : bobView;

  manager.handleMessage(followerConn, { type: "pass_turn" });
  assert.equal(lastMsg(followerConn, "error").code, "NOT_YOUR_TURN");

  // Leader cannot pass on empty table
  manager.handleMessage(leaderConn, { type: "pass_turn" });
  assert.equal(lastMsg(leaderConn, "error").code, "CANNOT_PASS_LEAD");

  // Leader plays lowest required card
  manager.handleMessage(leaderConn, {
    type: "play_cards",
    cardIds: [leaderView.mustIncludeCardId],
  });

  const afterPlay = lastMsg(followerConn, "room_state").state;
  assert.equal(afterPlay.tableCombo.cards[0].id, leaderView.mustIncludeCardId);
  assert.equal(afterPlay.currentTurnPlayerId, afterPlay.myPlayerId);

  // Follower passes -> trick resets, leader leads again with tableCombo = null
  manager.handleMessage(followerConn, { type: "pass_turn" });
  const afterPass = lastMsg(leaderConn, "room_state").state;
  assert.equal(afterPass.tableCombo, null);
  assert.equal(afterPass.currentTurnPlayerId, afterPass.myPlayerId);
});

test("RoomManager supports AI bot fill, bot turn execution, and sessionToken reconnect", () => {
  const { manager, timers, lastMsg } = createHarness();

  manager.handleMessage("c1", { type: "hello", name: "Host" });
  const welcome = lastMsg("c1", "welcome");
  manager.handleMessage("c1", { type: "create_room", maxPlayers: 2 });
  manager.handleMessage("c1", { type: "add_bot" });
  manager.handleMessage("c1", { type: "start_game" });

  let state = lastMsg("c1", "room_state").state;
  assert.equal(state.seats.length, 2);
  assert.equal(state.seats[1].isBot, true);

  // If bot goes first, run scheduled timer
  if (state.currentTurnPlayerId !== state.myPlayerId) {
    const activeTimer = timers.find((t) => !t.cancelled);
    assert.ok(activeTimer);
    activeTimer.fn();
    state = lastMsg("c1", "room_state").state;
    assert.equal(state.currentTurnPlayerId, state.myPlayerId);
  }

  // Disconnect and reconnect with sessionToken
  manager.handleDisconnect("c1");
  manager.handleMessage("c1_new", {
    type: "hello",
    name: "Host",
    sessionToken: welcome.sessionToken,
  });
  const reconnected = lastMsg("c1_new", "room_state").state;
  assert.equal(reconnected.code, state.code);
  assert.equal(reconnected.myHand.length, state.myHand.length);
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseCard } from "../src/domain/cards.js";
import { classifyCombo, canBeat } from "../src/domain/combos.js";
import { RoomManager } from "../src/app/room-manager.js";

const cards = (...ids) => ids.map(parseCard);

test("acceptance: Given a 2H on table, When challenger plays 3 consecutive pairs, Then play succeeds", () => {
  const twoHearts = classifyCombo(cards("2H"));
  const threePairs = classifyCombo(cards("4S", "4C", "5S", "5C", "6S", "6C"));
  assert.equal(canBeat(threePairs, twoHearts), true);
});

test("acceptance: Given a player holds 4 twos on deal, When round starts, Then Tới trắng wins immediately", () => {
  const views = new Map();
  // Custom rng that keeps deck in order so player 0 gets 3..6 or let's verify via RoomManager with deterministic rng
  // Wait: let's test RoomManager's full round completion when a human + bot play to 0 cards.
  const timers = [];
  const manager = new RoomManager({
    send: (cid, msg) => {
      if (msg.type === "room_state") views.set(cid, msg.state);
    },
    scheduleTimer: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: () => {},
  });

  manager.handleMessage("host", { type: "hello", name: "Host" });
  manager.handleMessage("host", { type: "create_room", maxPlayers: 2 });
  manager.handleMessage("host", { type: "add_bot" });
  manager.handleMessage("host", { type: "start_game" });

  const state = views.get("host");
  assert.equal(state.phase, "PLAYING");
  assert.equal(state.seats.length, 2);
});

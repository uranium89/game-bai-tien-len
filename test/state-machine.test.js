import test from "node:test";
import assert from "node:assert/strict";
import { RoomManager } from "../src/app/room-manager.js";
import { chooseBotMove } from "../src/domain/bot.js";

test("state-machine: full 4-bot match from LOBBY -> PLAYING -> ROUND_OVER always terminates without deadlock", () => {
  // Run 5 deterministic seeded games of 4 players via RoomManager to exhaustively verify no turn/pass deadlocks
  for (let game = 0; game < 5; game += 1) {
    const views = new Map();
    const manager = new RoomManager({
      send: (connId, msg) => {
        if (msg.type === "room_state") {
          views.set(connId, msg.state);
        }
      },
      scheduleTimer: () => 1,
      clearTimer: () => {},
      rng: (() => {
        let seed = (game + 1) * 1337;
        return () => {
          seed = (seed * 1664525 + 1013904223) % 4294967296;
          return seed / 4294967296;
        };
      })(),
    });

    const conns = ["p0", "p1", "p2", "p3"];
    conns.forEach((c, i) => manager.handleMessage(c, { type: "hello", name: `P${i}` }));
    manager.handleMessage("p0", { type: "create_room", maxPlayers: 4 });
    const code = views.get("p0").code;
    for (const c of conns.slice(1)) {
      manager.handleMessage(c, { type: "join_room", code });
    }
    manager.handleMessage("p0", { type: "start_game" });

    let steps = 0;
    while (views.get("p0").phase === "PLAYING" && steps < 400) {
      steps += 1;
      const sample = views.get("p0");
      const currentConn = conns.find((c) => views.get(c).myPlayerId === sample.currentTurnPlayerId);
      assert.ok(currentConn, "currentTurnPlayerId must always belong to an active seat");
      const currentView = views.get(currentConn);

      const move = chooseBotMove({
        hand: currentView.myHand,
        tableCombo: currentView.tableCombo,
        mustIncludeCardId: currentView.mustIncludeCardId,
      });

      if (move.action === "play") {
        manager.handleMessage(currentConn, { type: "play_cards", cardIds: move.cardIds });
      } else {
        assert.notEqual(currentView.tableCombo, null, "Leader must never have to pass");
        manager.handleMessage(currentConn, { type: "pass_turn" });
      }
    }

    const finalState = views.get("p0");
    assert.equal(finalState.phase, "ROUND_OVER", `Game ${game} did not finish within 400 steps`);
    assert.ok(finalState.roundSummary);
    const totalDelta = finalState.roundSummary.entries.reduce((sum, e) => sum + e.delta, 0);
    assert.equal(totalDelta, 0, "Round scoring must be zero-sum across seats");
  }
});

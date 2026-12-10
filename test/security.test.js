import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/main.js";
import { RoomManager } from "../src/app/room-manager.js";

test("security T3: static HTTP server blocks path traversal attempts", async () => {
  const app = createAppServer();
  const addr = await app.start(0, "127.0.0.1");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res1 = await fetch(`${baseUrl}/../package.json`);
    assert.ok(res1.status === 403 || res1.status === 404);
    const body1 = await res1.text();
    assert.equal(body1.includes("game-bai-tien-len"), false);

    const res2 = await fetch(`${baseUrl}/%2e%2e/src/main.js`);
    assert.ok(res2.status === 403 || res2.status === 404);
  } finally {
    await app.stop();
  }
});

test("security T1 & T6: RoomManager never leaks opponent hands and rejects invalid sessionTokens", () => {
  const sent = [];
  const manager = new RoomManager({
    send: (cid, msg) => sent.push({ cid, msg }),
    scheduleTimer: () => 1,
    clearTimer: () => {},
  });

  manager.handleMessage("c1", { type: "hello", name: "Alice" });
  manager.handleMessage("c2", { type: "hello", name: "Eve" });
  manager.handleMessage("c1", { type: "create_room", maxPlayers: 2 });
  const code = sent.filter((x) => x.cid === "c1" && x.msg.type === "room_state").at(-1).msg.state.code;
  manager.handleMessage("c2", { type: "join_room", code });
  manager.handleMessage("c1", { type: "start_game" });

  const evePayload = sent.filter((x) => x.cid === "c2" && x.msg.type === "room_state").at(-1).msg.state;
  const serialized = JSON.stringify(evePayload.seats);
  assert.equal(serialized.includes("hand"), false, "Opponent seats must never serialize hands");

  // Spoofing an unknown sessionToken issues a fresh playerId instead of hijacking Alice
  manager.handleMessage("c3", { type: "hello", name: "Spoofer", sessionToken: "forged-token" });
  const spooferWelcome = sent.filter((x) => x.cid === "c3" && x.msg.type === "welcome").at(-1).msg;
  const aliceWelcome = sent.filter((x) => x.cid === "c1" && x.msg.type === "welcome").at(-1).msg;
  assert.notEqual(spooferWelcome.playerId, aliceWelcome.playerId);
});

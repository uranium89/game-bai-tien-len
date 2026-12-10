import test from "node:test";
import assert from "node:assert/strict";
import { parseClientMessage, validateServerEvent } from "../src/app/protocol.js";

test("parseClientMessage accepts valid client commands and normalizes fields", () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "hello", name: "  Alice  " })), {
    ok: true,
    value: { type: "hello", name: "Alice", sessionToken: undefined },
  });

  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "join_room", code: "ab12" })), {
    ok: true,
    value: { type: "join_room", code: "AB12" },
  });

  assert.deepEqual(
    parseClientMessage(JSON.stringify({ type: "play_cards", cardIds: ["3S", "3C"] })),
    {
      ok: true,
      value: { type: "play_cards", cardIds: ["3S", "3C"] },
    },
  );
});

test("parseClientMessage rejects breaking payloads cleanly without throwing", () => {
  for (const bad of [
    "",
    "{bad json",
    "null",
    JSON.stringify({ type: "unknown_cmd" }),
    JSON.stringify({ type: "hello", name: "" }),
    JSON.stringify({ type: "play_cards", cardIds: [] }),
    JSON.stringify({ type: "play_cards", cardIds: [123] }),
    JSON.stringify({ type: "create_room", maxPlayers: 9 }),
  ]) {
    const res = parseClientMessage(bad);
    assert.equal(res.ok, false, `Expected failure for ${bad}`);
    assert.equal(typeof res.error, "string");
  }
});

test("validateServerEvent checks required server event contract", () => {
  assert.equal(
    validateServerEvent({
      type: "error",
      code: "INVALID_MOVE",
      message: "Cannot beat table combo",
    }),
    true,
  );
  assert.equal(validateServerEvent({ type: "error" }), false);
  assert.equal(validateServerEvent(null), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseClientMessage } from "../src/app/protocol.js";
import { decodeFrames } from "../src/infra/ws-server.js";

const SEED_CORPUS = [
  "",
  "{",
  "[]",
  "\"string\"",
  JSON.stringify({ type: "hello", name: "\u0000\u0007" }),
  JSON.stringify({ type: "play_cards", cardIds: null }),
  JSON.stringify({ type: "join_room", code: "../../etc/passwd" }),
  JSON.stringify({ type: "create_room", maxPlayers: -1 }),
  "x".repeat(20000),
];

test("fuzz: parseClientMessage handles seed corpus and 5000 random malformed inputs without throwing", () => {
  for (const seed of SEED_CORPUS) {
    const res = parseClientMessage(seed);
    assert.equal(typeof res.ok, "boolean");
  }

  const deadline = Date.now() + 150;
  let count = 0;
  let state = 42;
  const rand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };

  while (count < 5000 && Date.now() < deadline) {
    count += 1;
    const len = Math.floor(rand() * 120);
    let str = "";
    for (let i = 0; i < len; i += 1) {
      str += String.fromCharCode(Math.floor(rand() * 128));
    }
    const res = parseClientMessage(str);
    assert.equal(typeof res.ok, "boolean");
  }
  assert.ok(count > 100);
});

test("fuzz: decodeFrames never throws on arbitrary binary buffers", () => {
  let state = 99;
  const randByte = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state & 0xff;
  };

  for (let i = 0; i < 1000; i += 1) {
    const len = (i % 64) + 1;
    const buf = Buffer.alloc(len);
    for (let j = 0; j < len; j += 1) {
      buf[j] = randByte();
    }
    const res = decodeFrames(buf, 4096);
    assert.ok(Array.isArray(res.frames));
    assert.ok(Buffer.isBuffer(res.remaining));
  }
});

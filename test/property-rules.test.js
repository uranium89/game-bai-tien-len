import test from "node:test";
import assert from "node:assert/strict";
import { dealHands } from "../src/domain/cards.js";
import { classifyCombo, canBeat } from "../src/domain/combos.js";
import { enumerateCandidateCombos } from "../src/domain/bot.js";

function seededRng(seedInit) {
  let s = seedInit;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test("property: dealHands partitions 52 unique cards across 2..4 players with no duplicates", () => {
  const rng = seededRng(2026);
  for (let trial = 0; trial < 200; trial += 1) {
    const players = 2 + (trial % 3);
    const hands = dealHands(players, rng);
    assert.equal(hands.length, players);
    const seen = new Set();
    for (const h of hands) {
      assert.equal(h.length, 13);
      for (const c of h) {
        assert.equal(seen.has(c.id), false);
        seen.add(c.id);
      }
    }
    assert.equal(seen.size, players * 13);
  }
});

test("property: canBeat is irreflexive and asymmetric across enumerated hand combos", () => {
  const rng = seededRng(9001);
  for (let trial = 0; trial < 40; trial += 1) {
    const [handA, handB] = dealHands(2, rng);
    const combosA = enumerateCandidateCombos(handA);
    const combosB = enumerateCandidateCombos(handB);

    for (const c of combosA) {
      assert.equal(canBeat(c, c), false, "No combo may beat itself");
      const reversed = classifyCombo([...c.cards].reverse());
      assert.deepEqual(reversed, c, "classifyCombo must be order-independent");
    }

    for (const a of combosA.slice(0, 20)) {
      for (const b of combosB.slice(0, 20)) {
        if (canBeat(a, b)) {
          assert.equal(canBeat(b, a), false, "canBeat must be asymmetric");
        }
      }
    }
  }
});

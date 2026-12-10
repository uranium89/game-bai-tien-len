import test from "node:test";
import assert from "node:assert/strict";
import { parseCard } from "../src/domain/cards.js";
import { classifyCombo, canBeat } from "../src/domain/combos.js";
import { findOpeningLead, validatePlay } from "../src/domain/rules.js";

const cards = (...ids) => ids.map(parseCard);

test("regression: 2 may never appear in a straight or consecutive pairs", () => {
  assert.equal(classifyCombo(cards("JS", "QC", "KD", "AH", "2S")), null);
  assert.equal(classifyCombo(cards("QS", "QC", "KS", "KC", "AS", "AC", "2S", "2C")), null);
});

test("regression: 3 consecutive pairs cannot beat a pair of 2s", () => {
  const threePairs = classifyCombo(cards("9S", "9C", "10S", "10C", "JS", "JC"));
  const pairOfTwos = classifyCombo(cards("2S", "2C"));
  assert.equal(canBeat(threePairs, pairOfTwos), false);
});

test("regression: opening play on round 1 must include lowest card (3S)", () => {
  const p1Hand = cards("3S", "5C", "5D");
  const p2Hand = cards("4S", "6C", "7D");
  const lead = findOpeningLead(
    [
      { id: "p1", hand: p1Hand },
      { id: "p2", hand: p2Hand },
    ],
    null,
  );
  assert.equal(lead.leadPlayerId, "p1");
  assert.equal(lead.mustIncludeCardId, "3S");
  const without3S = validatePlay({
    hand: p1Hand,
    cardIds: ["5C", "5D"],
    tableCombo: null,
    mustIncludeCardId: lead.mustIncludeCardId,
  });
  assert.equal(without3S.ok, false);
});

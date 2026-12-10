import test from "node:test";
import assert from "node:assert/strict";
import { parseCard } from "../src/domain/cards.js";
import {
  detectInstantWin,
  findOpeningLead,
  validatePlay,
  scoreRound,
} from "../src/domain/rules.js";

const cards = (...ids) => ids.map(parseCard);

test("detectInstantWin identifies four 2s, dragon straight, 6 pairs, and first-round four 3s", () => {
  const fourTwos = cards("3S", "4C", "5D", "6H", "7S", "8C", "9D", "10H", "JS", "2S", "2C", "2D", "2H");
  assert.equal(detectInstantWin(fourTwos, false), "FOUR_TWOS");

  const dragon = cards("3S", "4C", "5D", "6H", "7S", "8C", "9D", "10H", "JS", "QC", "KD", "AH", "2S");
  assert.equal(detectInstantWin(dragon, false), "DRAGON_STRAIGHT");

  const sixPairs = cards("3S", "3C", "5D", "5H", "7S", "7C", "9D", "9H", "JS", "JC", "KD", "KH", "2S");
  assert.equal(detectInstantWin(sixPairs, false), "SIX_PAIRS");

  const fourThrees = cards("3S", "3C", "3D", "3H", "5S", "6C", "7D", "8H", "9S", "10C", "JD", "QH", "KS");
  assert.equal(detectInstantWin(fourThrees, true), "FOUR_THREES");
  assert.equal(detectInstantWin(fourThrees, false), null);
});

test("findOpeningLead picks lowest dealt card on round 1 and previous winner thereafter", () => {
  const seats = [
    { id: "p1", hand: cards("4S", "7H") },
    { id: "p2", hand: cards("3C", "9D") },
    { id: "p3", hand: cards("3S", "KH") },
  ];
  assert.deepEqual(findOpeningLead(seats, null), {
    leadPlayerId: "p3",
    mustIncludeCardId: "3S",
  });
  assert.deepEqual(findOpeningLead(seats, "p1"), {
    leadPlayerId: "p1",
    mustIncludeCardId: null,
  });
});

test("validatePlay enforces ownership, mustIncludeCardId, combo validity, and beating rules", () => {
  const hand = cards("3S", "3C", "4D", "5H", "2S");

  assert.equal(
    validatePlay({ hand, cardIds: ["3C"], tableCombo: null, mustIncludeCardId: "3S" }).ok,
    false,
  );
  assert.equal(
    validatePlay({ hand, cardIds: ["3S", "3C"], tableCombo: null, mustIncludeCardId: "3S" }).ok,
    true,
  );
  assert.equal(
    validatePlay({ hand, cardIds: ["AS"], tableCombo: null, mustIncludeCardId: null }).ok,
    false,
  );
  assert.equal(
    validatePlay({ hand, cardIds: ["3S", "4D"], tableCombo: null, mustIncludeCardId: null }).ok,
    false,
  );
});

test("scoreRound penalizes remaining cards, burnt 2s, and Cóng (13 cards)", () => {
  const seats = [
    { id: "w", name: "Winner", hand: [] },
    { id: "a", name: "A", hand: cards("4S", "2S", "2H") }, // 3 cards + 2(black) + 4(red) = 9
    {
      id: "b",
      name: "B",
      hand: cards("3S", "4S", "5S", "6S", "7S", "8S", "9S", "10S", "JS", "QS", "KS", "AS", "3C"), // 13 cards -> Cóng 26
    },
  ];
  const summary = scoreRound({ seats, winnerId: "w", instantWinReason: null });
  const deltaById = Object.fromEntries(summary.entries.map((e) => [e.playerId, e.delta]));
  assert.equal(deltaById.a, -9);
  assert.equal(deltaById.b, -26);
  assert.equal(deltaById.w, 35);
});

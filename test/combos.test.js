import test from "node:test";
import assert from "node:assert/strict";
import { parseCard } from "../src/domain/cards.js";
import { classifyCombo, canBeat } from "../src/domain/combos.js";

const cards = (...ids) => ids.map(parseCard);

test("classifyCombo identifies single, pair, triple, quad, straight, and consecutive pairs", () => {
  assert.equal(classifyCombo(cards("3S")).type, "SINGLE");
  assert.equal(classifyCombo(cards("7S", "7H")).type, "PAIR");
  assert.equal(classifyCombo(cards("JS", "JC", "JD")).type, "TRIPLE");
  assert.equal(classifyCombo(cards("9S", "9C", "9D", "9H")).type, "QUAD");

  const straight = classifyCombo(cards("10S", "JC", "QD", "KH", "AS"));
  assert.equal(straight.type, "STRAIGHT");
  assert.equal(straight.length, 5);

  const threePairs = classifyCombo(cards("3S", "3D", "4C", "4H", "5S", "5C"));
  assert.equal(threePairs.type, "CONSECUTIVE_PAIRS");
  assert.equal(threePairs.pairCount, 3);
});

test("classifyCombo rejects straights or consecutive pairs containing 2, or duplicate/mixed cards", () => {
  assert.equal(classifyCombo([]), null);
  assert.equal(classifyCombo(cards("QS", "KC", "AD", "2H")), null);
  assert.equal(classifyCombo(cards("AS", "2C", "3D")), null);
  assert.equal(classifyCombo(cards("KS", "KH", "AS", "AD", "2S", "2C")), null);
  assert.equal(classifyCombo(cards("3S", "3S")), null);
  assert.equal(classifyCombo(cards("3S", "4C")), null);
  assert.equal(classifyCombo(cards("3S", "3C", "4D", "4H")), null);
});

test("canBeat enforces normal combo matching and Tiến Lên Miền Nam bomb hierarchy", () => {
  const twoSpade = classifyCombo(cards("2S"));
  const twoHeart = classifyCombo(cards("2H"));
  const pairTwos = classifyCombo(cards("2S", "2H"));
  const threePairsLow = classifyCombo(cards("3S", "3C", "4S", "4C", "5S", "5C"));
  const threePairsHigh = classifyCombo(cards("6S", "6C", "7S", "7C", "8S", "8C"));
  const quadFive = classifyCombo(cards("5S", "5C", "5D", "5H"));
  const quadSix = classifyCombo(cards("6S", "6C", "6D", "6H"));
  const fourPairs = classifyCombo(cards("3S", "3C", "4S", "4C", "5S", "5C", "6S", "6C"));

  assert.equal(canBeat(twoHeart, twoSpade), true);
  assert.equal(canBeat(twoSpade, twoHeart), false);

  // 3 consecutive pairs chops a single 2 and smaller 3 pairs, NOT a pair of 2s or quad
  assert.equal(canBeat(threePairsLow, twoHeart), true);
  assert.equal(canBeat(threePairsHigh, threePairsLow), true);
  assert.equal(canBeat(threePairsLow, pairTwos), false);
  assert.equal(canBeat(threePairsLow, quadFive), false);

  // Quad chops single 2, pair of 2s, 3 pairs, smaller quad
  assert.equal(canBeat(quadFive, twoHeart), true);
  assert.equal(canBeat(quadFive, pairTwos), true);
  assert.equal(canBeat(quadFive, threePairsHigh), true);
  assert.equal(canBeat(quadSix, quadFive), true);
  assert.equal(canBeat(quadFive, quadSix), false);

  // 4 consecutive pairs chops single 2, pair of 2s, 3 pairs, quad
  assert.equal(canBeat(fourPairs, twoHeart), true);
  assert.equal(canBeat(fourPairs, pairTwos), true);
  assert.equal(canBeat(fourPairs, threePairsHigh), true);
  assert.equal(canBeat(fourPairs, quadSix), true);
  assert.equal(canBeat(quadSix, fourPairs), false);

  // Leading an empty table accepts any valid combo
  assert.equal(canBeat(classifyCombo(cards("3S")), null), true);
});

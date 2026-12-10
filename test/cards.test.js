import test from "node:test";
import assert from "node:assert/strict";
import { createDeck, dealHands, parseCard, sortCards, compareCards } from "../src/domain/cards.js";

test("createDeck produces 52 unique cards with valid rank and suit bounds", () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);
  const ids = new Set(deck.map((c) => c.id));
  assert.equal(ids.size, 52);
  for (const card of deck) {
    assert.ok(card.rank >= 0 && card.rank <= 12);
    assert.ok(card.suit >= 0 && card.suit <= 3);
  }
});

test("compareCards orders rank 3..A..2 and suit S < C < D < H", () => {
  assert.ok(compareCards(parseCard("3S"), parseCard("3C")) < 0);
  assert.ok(compareCards(parseCard("3C"), parseCard("3D")) < 0);
  assert.ok(compareCards(parseCard("3D"), parseCard("3H")) < 0);
  assert.ok(compareCards(parseCard("AH"), parseCard("2S")) < 0);
  assert.ok(compareCards(parseCard("2D"), parseCard("2H")) < 0);
});

test("parseCard rejects invalid card IDs", () => {
  assert.throws(() => parseCard("1S"));
  assert.throws(() => parseCard("3X"));
  assert.throws(() => parseCard(""));
});

test("sortCards sorts hand ascending and dealHands deals 13 disjoint cards per player", () => {
  const hands = dealHands(4, () => 0.5);
  assert.equal(hands.length, 4);
  const seen = new Set();
  for (const hand of hands) {
    assert.equal(hand.length, 13);
    for (const card of hand) {
      assert.equal(seen.has(card.id), false);
      seen.add(card.id);
    }
    const sorted = sortCards(hand);
    for (let i = 1; i < sorted.length; i += 1) {
      assert.ok(compareCards(sorted[i - 1], sorted[i]) < 0);
    }
  }
  assert.equal(seen.size, 52);
});

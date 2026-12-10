/**
 * Card primitives and deck utilities for Tiến Lên Miền Nam.
 * Rank order: 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2 (0..12)
 * Suit order: S (♠) < C (♣) < D (♦) < H (♥) (0..3)
 */

export const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
export const SUITS = ["S", "C", "D", "H"];

export const SUIT_SYMBOLS = Object.freeze({
  S: "♠",
  C: "♣",
  D: "♦",
  H: "♥",
});

const RANK_INDEX = new Map(RANKS.map((r, i) => [r, i]));
const SUIT_INDEX = new Map(SUITS.map((s, i) => [s, i]));

/**
 * Parse a card ID like "3S", "10H", "2D" into a Card value object.
 * @param {string} id
 * @returns {{ id: string, rank: number, suit: number, strength: number }}
 */
export function parseCard(id) {
  if (typeof id !== "string" || id.length < 2 || id.length > 3) {
    throw new Error(`Invalid card id: ${String(id)}`);
  }
  const upper = id.toUpperCase();
  const suitChar = upper.slice(-1);
  const rankStr = upper.slice(0, -1);
  const rank = RANK_INDEX.get(rankStr);
  const suit = SUIT_INDEX.get(suitChar);
  if (rank === undefined || suit === undefined) {
    throw new Error(`Invalid card id: ${id}`);
  }
  return {
    id: `${rankStr}${suitChar}`,
    rank,
    suit,
    strength: rank * 4 + suit,
  };
}

/**
 * Format rank + suit indices into a canonical card ID.
 * @param {number} rank
 * @param {number} suit
 * @returns {string}
 */
export function formatCard(rank, suit) {
  if (rank < 0 || rank >= RANKS.length || suit < 0 || suit >= SUITS.length) {
    throw new Error(`Invalid rank/suit: ${rank}, ${suit}`);
  }
  return `${RANKS[rank]}${SUITS[suit]}`;
}

/**
 * Compare two cards ascending by Tiến Lên Miền Nam order.
 * @param {{ strength: number }} a
 * @param {{ strength: number }} b
 * @returns {number}
 */
export function compareCards(a, b) {
  return a.strength - b.strength;
}

/**
 * Return a new sorted array of cards ascending by strength.
 * @param {Array<{ strength: number }>} cards
 */
export function sortCards(cards) {
  return [...cards].sort(compareCards);
}

/**
 * Build a fresh ordered 52-card deck.
 */
export function createDeck() {
  const deck = [];
  for (let rank = 0; rank < RANKS.length; rank += 1) {
    for (let suit = 0; suit < SUITS.length; suit += 1) {
      deck.push({
        id: formatCard(rank, suit),
        rank,
        suit,
        strength: rank * 4 + suit,
      });
    }
  }
  return deck;
}

/**
 * Fisher-Yates shuffle returning a new array.
 * @param {Array} items
 * @param {() => number} [rng]
 */
export function shuffle(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Deal 13 sorted cards to each of `playerCount` players (2..4).
 * @param {number} playerCount
 * @param {() => number} [rng]
 */
export function dealHands(playerCount, rng = Math.random) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
    throw new Error(`playerCount must be 2..4, got ${playerCount}`);
  }
  const shuffled = shuffle(createDeck(), rng);
  const hands = [];
  for (let p = 0; p < playerCount; p += 1) {
    hands.push(sortCards(shuffled.slice(p * 13, (p + 1) * 13)));
  }
  return hands;
}

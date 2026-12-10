import { sortCards } from "./cards.js";

const TWO_RANK = 12;

/**
 * Classify an array of cards into a Tiến Lên Miền Nam combination, or null if invalid.
 * @param {Array<{ id: string, rank: number, suit: number, strength: number }>} rawCards
 */
export function classifyCombo(rawCards) {
  if (!Array.isArray(rawCards) || rawCards.length === 0) {
    return null;
  }

  const cards = sortCards(rawCards);
  for (let i = 1; i < cards.length; i += 1) {
    if (cards[i].id === cards[i - 1].id) {
      return null;
    }
  }

  const len = cards.length;
  const highest = cards[len - 1];

  if (len === 1) {
    return {
      type: "SINGLE",
      length: 1,
      strength: highest.strength,
      maxRank: highest.rank,
      cards,
    };
  }

  const allSameRank = cards.every((c) => c.rank === cards[0].rank);
  if (allSameRank) {
    if (len === 2) {
      return { type: "PAIR", length: 2, strength: highest.strength, maxRank: highest.rank, cards };
    }
    if (len === 3) {
      return { type: "TRIPLE", length: 3, strength: highest.strength, maxRank: highest.rank, cards };
    }
    if (len === 4) {
      return { type: "QUAD", length: 4, strength: highest.strength, maxRank: highest.rank, cards };
    }
    return null;
  }

  // Straights and consecutive pairs may never include 2 (rank 12).
  if (highest.rank === TWO_RANK) {
    return null;
  }

  if (len >= 3) {
    let isStraight = true;
    for (let i = 1; i < len; i += 1) {
      if (cards[i].rank !== cards[i - 1].rank + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight) {
      return {
        type: "STRAIGHT",
        length: len,
        strength: highest.strength,
        maxRank: highest.rank,
        cards,
      };
    }
  }

  if (len >= 6 && len % 2 === 0) {
    const pairCount = len / 2;
    let isConsecutivePairs = true;
    for (let p = 0; p < pairCount; p += 1) {
      const c1 = cards[p * 2];
      const c2 = cards[p * 2 + 1];
      if (c1.rank !== c2.rank) {
        isConsecutivePairs = false;
        break;
      }
      if (p > 0 && c1.rank !== cards[(p - 1) * 2].rank + 1) {
        isConsecutivePairs = false;
        break;
      }
    }
    if (isConsecutivePairs) {
      return {
        type: "CONSECUTIVE_PAIRS",
        length: len,
        pairCount,
        strength: highest.strength,
        maxRank: highest.rank,
        cards,
      };
    }
  }

  return null;
}

/**
 * Determine whether a combo counts as a bomb ("hàng" — quad or 3+ consecutive pairs).
 * @param {{ type: string }} combo
 */
export function isBomb(combo) {
  return Boolean(combo && (combo.type === "QUAD" || combo.type === "CONSECUTIVE_PAIRS"));
}

/**
 * Determine whether `playCombo` legally beats `tableCombo` in Tiến Lên Miền Nam.
 * @param {ReturnType<typeof classifyCombo>} playCombo
 * @param {ReturnType<typeof classifyCombo> | null} tableCombo
 */
export function canBeat(playCombo, tableCombo) {
  if (!playCombo) {
    return false;
  }
  if (!tableCombo) {
    return true;
  }

  // Same-type comparison
  if (playCombo.type === tableCombo.type) {
    if (playCombo.type === "STRAIGHT" || playCombo.type === "CONSECUTIVE_PAIRS") {
      if (playCombo.length !== tableCombo.length) {
        return playCombo.type === "CONSECUTIVE_PAIRS" && playCombo.pairCount > tableCombo.pairCount;
      }
    }
    return playCombo.strength > tableCombo.strength;
  }

  // Bomb ("Chặt") cross-type hierarchy
  const targetIsSingleTwo = tableCombo.type === "SINGLE" && tableCombo.maxRank === TWO_RANK;
  const targetIsPairTwos = tableCombo.type === "PAIR" && tableCombo.maxRank === TWO_RANK;

  if (playCombo.type === "CONSECUTIVE_PAIRS") {
    if (playCombo.pairCount === 3) {
      return targetIsSingleTwo;
    }
    if (playCombo.pairCount >= 4) {
      return (
        targetIsSingleTwo ||
        targetIsPairTwos ||
        tableCombo.type === "QUAD"
      );
    }
  }

  if (playCombo.type === "QUAD") {
    return (
      targetIsSingleTwo ||
      targetIsPairTwos ||
      (tableCombo.type === "CONSECUTIVE_PAIRS" && tableCombo.pairCount === 3)
    );
  }

  return false;
}

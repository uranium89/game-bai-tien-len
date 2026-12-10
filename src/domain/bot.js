import { sortCards } from "./cards.js";
import { classifyCombo, canBeat, isBomb } from "./combos.js";

/**
 * Group sorted hand cards by rank index (0..12).
 * @param {Array<{ rank: number }>} hand
 */
function groupByRank(hand) {
  const groups = Array.from({ length: 13 }, () => []);
  for (const card of sortCards(hand)) {
    groups[card.rank].push(card);
  }
  return groups;
}

/**
 * Generate all valid combos present in `hand` (lowest cards per rank for straights/pairs).
 * @param {Array<any>} hand
 */
export function enumerateCandidateCombos(hand) {
  const sorted = sortCards(hand);
  const groups = groupByRank(sorted);
  const candidates = [];

  for (const card of sorted) {
    candidates.push(classifyCombo([card]));
  }

  for (let r = 0; r <= 12; r += 1) {
    const g = groups[r];
    if (g.length >= 2) {
      candidates.push(classifyCombo(g.slice(0, 2)));
      if (g.length >= 3) {
        // Also consider highest pair of that rank to beat a mid-suit pair
        candidates.push(classifyCombo(g.slice(-2)));
        candidates.push(classifyCombo(g.slice(0, 3)));
      }
      if (g.length === 4) {
        candidates.push(classifyCombo(g));
      }
    }
  }

  // Straights (length 3..12, ranks 0..11)
  for (let start = 0; start <= 9; start += 1) {
    if (groups[start].length === 0) {
      continue;
    }
    const picked = [groups[start][0]];
    for (let next = start + 1; next <= 11; next += 1) {
      if (groups[next].length === 0) {
        break;
      }
      picked.push(groups[next][0]);
      if (picked.length >= 3) {
        candidates.push(classifyCombo(picked));
        // If highest rank has multiple cards, include strongest top card variant
        const topGroup = groups[next];
        if (topGroup.length > 1) {
          candidates.push(classifyCombo([...picked.slice(0, -1), topGroup[topGroup.length - 1]]));
        }
      }
    }
  }

  // Consecutive pairs (3+ pairs, ranks 0..11)
  for (let start = 0; start <= 9; start += 1) {
    if (groups[start].length < 2) {
      continue;
    }
    const picked = [...groups[start].slice(0, 2)];
    for (let next = start + 1; next <= 11; next += 1) {
      if (groups[next].length < 2) {
        break;
      }
      picked.push(groups[next][0], groups[next][1]);
      if (picked.length >= 6) {
        candidates.push(classifyCombo(picked));
      }
    }
  }

  return candidates.filter(Boolean);
}

/**
 * Find all legal beating plays for the current turn, ordered from preferred to least preferred.
 * @param {{ hand: Array<any>, tableCombo: any, mustIncludeCardId: string | null }} params
 */
export function findAllBeatingCombos({ hand, tableCombo, mustIncludeCardId }) {
  const all = enumerateCandidateCombos(hand);
  const legal = all.filter((combo) => {
    if (mustIncludeCardId && !combo.cards.some((c) => c.id === mustIncludeCardId)) {
      return false;
    }
    return canBeat(combo, tableCombo);
  });

  // Deduplicate by exact sorted cardIds
  const deduped = [];
  const seen = new Set();
  for (const combo of legal) {
    const key = combo.cards.map((c) => c.id).join(",");
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(combo);
    }
  }

  deduped.sort((a, b) => {
    // Immediate win plays first!
    const aWins = a.cards.length === hand.length ? 0 : 1;
    const bWins = b.cards.length === hand.length ? 0 : 1;
    if (aWins !== bWins) {
      return aWins - bWins;
    }

    if (!tableCombo) {
      // When leading, shed multi-card non-bomb combos first (straights, triples, pairs) before singles
      const aBomb = isBomb(a) ? 1 : 0;
      const bBomb = isBomb(b) ? 1 : 0;
      if (aBomb !== bBomb) {
        return aBomb - bBomb;
      }
      if (a.cards.length !== b.cards.length) {
        return b.cards.length - a.cards.length;
      }
      return a.strength - b.strength;
    }

    // When responding, prefer non-bombs before bombs, and lowest winning strength first
    const aBomb = isBomb(a) ? 1 : 0;
    const bBomb = isBomb(b) ? 1 : 0;
    if (aBomb !== bBomb) {
      return aBomb - bBomb;
    }
    return a.strength - b.strength;
  });

  return deduped;
}

/**
 * Choose a move for an AI bot (or hint suggestion for a human player).
 * @param {{ hand: Array<any>, tableCombo: any, mustIncludeCardId: string | null }} params
 * @returns {{ action: "play", cardIds: string[], combo: any } | { action: "pass" }}
 */
export function chooseBotMove({ hand, tableCombo, mustIncludeCardId }) {
  const options = findAllBeatingCombos({ hand, tableCombo, mustIncludeCardId });
  if (options.length === 0) {
    return { action: "pass" };
  }
  const chosen = options[0];
  return {
    action: "play",
    cardIds: chosen.cards.map((c) => c.id),
    combo: chosen,
  };
}

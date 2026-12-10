import { sortCards } from "./cards.js";
import { classifyCombo, canBeat } from "./combos.js";

const TWO_RANK = 12;
const THREE_RANK = 0;

/**
 * Count occurrences per rank in a hand.
 * @param {Array<{ rank: number }>} hand
 */
function countByRank(hand) {
  const counts = new Array(13).fill(0);
  for (const card of hand) {
    counts[card.rank] += 1;
  }
  return counts;
}

/**
 * Detect Tiến Lên Miền Nam instant win ("Tới trắng") on a 13-card deal.
 * @param {Array<{ id: string, rank: number, suit: number, strength: number }>} hand
 * @param {boolean} isFirstRound
 * @returns {"FOUR_TWOS" | "FOUR_THREES" | "DRAGON_STRAIGHT" | "FIVE_CONSECUTIVE_PAIRS" | "SIX_PAIRS" | null}
 */
export function detectInstantWin(hand, isFirstRound) {
  if (!Array.isArray(hand) || hand.length !== 13) {
    return null;
  }
  const counts = countByRank(hand);

  if (counts[TWO_RANK] === 4) {
    return "FOUR_TWOS";
  }
  if (isFirstRound && counts[THREE_RANK] === 4) {
    return "FOUR_THREES";
  }

  // Dragon straight: at least one of every rank 3..A (0..11)
  let hasDragon = true;
  for (let r = 0; r <= 11; r += 1) {
    if (counts[r] === 0) {
      hasDragon = false;
      break;
    }
  }
  if (hasDragon) {
    return "DRAGON_STRAIGHT";
  }

  // 5 consecutive pairs (excluding 2)
  let consecPairs = 0;
  for (let r = 0; r <= 11; r += 1) {
    if (counts[r] >= 2) {
      consecPairs += 1;
      if (consecPairs >= 5) {
        return "FIVE_CONSECUTIVE_PAIRS";
      }
    } else {
      consecPairs = 0;
    }
  }

  // 6 pairs total (a quad counts as 2 pairs)
  let totalPairs = 0;
  for (let r = 0; r <= 12; r += 1) {
    totalPairs += Math.floor(counts[r] / 2);
  }
  if (totalPairs >= 6) {
    return "SIX_PAIRS";
  }

  return null;
}

/**
 * Determine who leads the round and whether they must include their lowest card.
 * @param {Array<{ id: string, hand: Array<{ id: string, strength: number }> }>} seats
 * @param {string | null} previousWinnerId
 */
export function findOpeningLead(seats, previousWinnerId) {
  if (previousWinnerId && seats.some((s) => s.id === previousWinnerId)) {
    return { leadPlayerId: previousWinnerId, mustIncludeCardId: null };
  }

  let bestSeatId = seats[0].id;
  let lowestCard = null;
  for (const seat of seats) {
    for (const card of seat.hand) {
      if (!lowestCard || card.strength < lowestCard.strength) {
        lowestCard = card;
        bestSeatId = seat.id;
      }
    }
  }
  return {
    leadPlayerId: bestSeatId,
    mustIncludeCardId: lowestCard ? lowestCard.id : null,
  };
}

/**
 * Validate a proposed play by a player.
 * @param {{ hand: Array<any>, cardIds: string[], tableCombo: any, mustIncludeCardId: string | null }} params
 */
export function validatePlay({ hand, cardIds, tableCombo, mustIncludeCardId }) {
  if (!Array.isArray(cardIds) || cardIds.length === 0) {
    return { ok: false, code: "EMPTY_PLAY", message: "Select at least one card to play." };
  }

  const byId = new Map(hand.map((c) => [c.id, c]));
  const selected = [];
  const seen = new Set();
  for (const rawId of cardIds) {
    const id = String(rawId).toUpperCase();
    if (seen.has(id)) {
      return { ok: false, code: "DUPLICATE_CARD", message: `Duplicate card ${id}.` };
    }
    const card = byId.get(id);
    if (!card) {
      return { ok: false, code: "CARD_NOT_IN_HAND", message: `You do not hold ${id}.` };
    }
    seen.add(id);
    selected.push(card);
  }

  if (mustIncludeCardId && !seen.has(mustIncludeCardId)) {
    return {
      ok: false,
      code: "MUST_INCLUDE_LOWEST",
      message: `Opening play must include ${mustIncludeCardId}.`,
    };
  }

  const combo = classifyCombo(sortCards(selected));
  if (!combo) {
    return { ok: false, code: "INVALID_COMBO", message: "Selected cards do not form a valid combination." };
  }

  if (!canBeat(combo, tableCombo)) {
    return { ok: false, code: "CANNOT_BEAT", message: "Play does not beat the current table combination." };
  }

  return { ok: true, combo };
}

/**
 * Count unplayed bombs (quads or 3+ consecutive pairs) in a losing hand.
 * @param {Array<{ rank: number }>} hand
 */
function countUnplayedBombs(hand) {
  const counts = countByRank(hand);
  let bombs = 0;
  for (let r = 0; r <= 12; r += 1) {
    if (counts[r] === 4) {
      bombs += 1;
    }
  }
  let streak = 0;
  for (let r = 0; r <= 11; r += 1) {
    if (counts[r] >= 2) {
      streak += 1;
    } else {
      if (streak >= 3) {
        bombs += 1;
      }
      streak = 0;
    }
  }
  if (streak >= 3) {
    bombs += 1;
  }
  return bombs;
}

/**
 * Score a completed round and return per-player deltas and breakdown.
 * @param {{ seats: Array<{ id: string, name: string, hand: Array<any> }>, winnerId: string, instantWinReason: string | null }} params
 */
export function scoreRound({ seats, winnerId, instantWinReason }) {
  const entries = [];
  let winnerGain = 0;

  for (const seat of seats) {
    if (seat.id === winnerId) {
      continue;
    }
    if (instantWinReason) {
      const penalty = 26;
      winnerGain += penalty;
      entries.push({
        playerId: seat.id,
        name: seat.name,
        remainingCards: seat.hand.length,
        burntTwos: 0,
        burntBombs: 0,
        cong: false,
        delta: -penalty,
      });
      continue;
    }

    const remaining = seat.hand.length;
    const cong = remaining === 13;
    const base = cong ? 26 : remaining;

    let burntTwos = 0;
    let twoPenalty = 0;
    for (const card of seat.hand) {
      if (card.rank === TWO_RANK) {
        burntTwos += 1;
        // Black 2s (spade/club: suit 0,1) = 2 pts; Red 2s (diamond/heart: suit 2,3) = 4 pts
        twoPenalty += card.suit >= 2 ? 4 : 2;
      }
    }

    const burntBombs = countUnplayedBombs(seat.hand);
    const bombPenalty = burntBombs * 4;
    const totalLoss = base + twoPenalty + bombPenalty;
    winnerGain += totalLoss;

    entries.push({
      playerId: seat.id,
      name: seat.name,
      remainingCards: remaining,
      burntTwos,
      burntBombs,
      cong,
      delta: -totalLoss,
    });
  }

  const winnerSeat = seats.find((s) => s.id === winnerId);
  entries.unshift({
    playerId: winnerId,
    name: winnerSeat ? winnerSeat.name : winnerId,
    remainingCards: 0,
    burntTwos: 0,
    burntBombs: 0,
    cong: false,
    delta: winnerGain,
  });

  return {
    winnerId,
    instantWinReason,
    entries,
  };
}

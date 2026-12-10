import test from "node:test";
import assert from "node:assert/strict";
import { parseCard } from "../src/domain/cards.js";
import { classifyCombo, canBeat } from "../src/domain/combos.js";
import { chooseBotMove } from "../src/domain/bot.js";

const cards = (...ids) => ids.map(parseCard);

test("chooseBotMove always plays when leading and includes mustIncludeCardId when required", () => {
  const hand = cards("3S", "4C", "5D", "9H", "2S");
  const move = chooseBotMove({ hand, tableCombo: null, mustIncludeCardId: "3S" });
  assert.equal(move.action, "play");
  assert.ok(move.cardIds.includes("3S"));
  const combo = classifyCombo(move.cardIds.map(parseCard));
  assert.ok(combo !== null);
});

test("chooseBotMove beats table combo when possible and passes when unable", () => {
  const hand = cards("4S", "7C", "7D", "JH");
  const tablePair = classifyCombo(cards("6S", "6H"));
  const beat = chooseBotMove({ hand, tableCombo: tablePair, mustIncludeCardId: null });
  assert.equal(beat.action, "play");
  assert.deepEqual(beat.cardIds, ["7C", "7D"]);
  assert.equal(canBeat(classifyCombo(beat.cardIds.map(parseCard)), tablePair), true);

  const highPair = classifyCombo(cards("AS", "AH"));
  const pass = chooseBotMove({ hand, tableCombo: highPair, mustIncludeCardId: null });
  assert.deepEqual(pass, { action: "pass" });
});

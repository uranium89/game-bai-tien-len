import { performance } from "node:perf_hooks";
import { dealHands } from "../src/domain/cards.js";
import { classifyCombo } from "../src/domain/combos.js";
import { chooseBotMove } from "../src/domain/bot.js";

const hands = dealHands(4, () => 0.42);
const sampleCombo = hands[0].slice(0, 5);

const t0 = performance.now();
for (let i = 0; i < 20000; i += 1) {
  classifyCombo(sampleCombo);
}
const t1 = performance.now();
const classifyMs = t1 - t0;

const t2 = performance.now();
for (let i = 0; i < 2000; i += 1) {
  chooseBotMove({ hand: hands[0], tableCombo: null, mustIncludeCardId: null });
}
const t3 = performance.now();
const botMs = t3 - t2;

console.log(
  `Benchmark: classifyCombo 20k ops in ${classifyMs.toFixed(1)}ms; chooseBotMove 2k ops in ${botMs.toFixed(1)}ms`,
);
if (classifyMs > 2000 || botMs > 2000) {
  console.error("Benchmark threshold exceeded!");
  process.exit(1);
}

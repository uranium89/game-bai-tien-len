import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LANG,
  TRANSLATIONS,
  t,
  formatComboLabel,
  translateServerError,
  translateLogEntry,
} from "../public/i18n.js";

test("i18n defaults to Vietnamese and keeps vi/en key parity", () => {
  assert.equal(DEFAULT_LANG, "vi");
  const viKeys = Object.keys(TRANSLATIONS.vi).sort();
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  assert.deepEqual(viKeys, enKeys);
});

test("i18n formats parameterized strings, combos, errors, and event logs in both languages", () => {
  assert.ok(t("vi", "title").includes("Tiến Lên"));
  assert.ok(t("en", "yourTurnLead").length > 0);
  assert.equal(t("vi", "seatCount", { count: 2, max: 4, phase: "Phòng chờ" }), "2/4 chỗ • Phòng chờ");
  assert.equal(t("en", "seatCount", { count: 2, max: 4, phase: "Lobby" }), "2/4 seats • Lobby");

  assert.equal(formatComboLabel({ type: "QUAD", length: 4 }, "vi"), "Tứ quý");
  assert.equal(formatComboLabel({ type: "QUAD", length: 4 }, "en"), "4-of-a-Kind (Tứ quý)");
  assert.equal(formatComboLabel({ type: "CONSECUTIVE_PAIRS", pairCount: 3 }, "vi"), "3 Đôi thông");

  assert.notEqual(
    translateServerError({ code: "NOT_YOUR_TURN", message: "Wait for your turn." }, "vi"),
    "Wait for your turn.",
  );

  const log = {
    type: "pass",
    text: "Minh passed.",
    key: "log.passed",
    params: { name: "Minh" },
  };
  assert.equal(translateLogEntry(log, "vi"), "Minh đã bỏ lượt.");
  assert.equal(translateLogEntry(log, "en"), "Minh passed.");
});

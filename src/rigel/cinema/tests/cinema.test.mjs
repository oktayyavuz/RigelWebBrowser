import test from "node:test";
import assert from "node:assert/strict";
import { clampRate, formatRate } from "../cinema.mjs";

test("clampRate clamps to [0.25, 4] with 2-decimal precision", () => {
  assert.equal(clampRate(1.25), 1.25);
  assert.equal(clampRate(0.1), 0.25);
  assert.equal(clampRate(9), 4);
  assert.equal(clampRate(NaN), 1);
});

test("formatRate uses Turkish decimal comma and multiplication sign", () => {
  assert.equal(formatRate(1), "1×");
  assert.equal(formatRate(1.25), "1,25×");
  assert.equal(formatRate(2), "2×");
});

import test from "node:test";
import assert from "node:assert/strict";
import { cleanPairs, leftWidth } from "../core.mjs";

test("oran piksele çevrilir, iki yan da kullanılabilir kalır", () => {
  assert.equal(leftWidth(67, 1200), 804);
  assert.equal(leftWidth(33, 1200), 396);
  assert.equal(leftWidth(33, 700), 280);
  assert.equal(leftWidth(67, 700), 420);
  assert.equal(leftWidth(67, 500), 250);
  assert.equal(leftWidth(50, 0), 0);
});

test("yalnız iki web adresi olan ikililer kalır", () => {
  const out = cleanPairs([
    { id: "a", name: " Belge ", urls: ["https://a.com/", "http://localhost:3000/"], ratio: 67.4 },
    { id: "b", urls: ["https://a.com/", "javascript:alert(1)"] },
    { id: "c", urls: ["https://a.com/"] },
    { id: "d", urls: ["https://a.com/", "file:///etc/passwd"] },
    null,
  ]);
  assert.deepEqual(out, [{ id: "a", name: "Belge", urls: ["https://a.com/", "http://localhost:3000/"], ratio: 67 }]);
  assert.deepEqual(cleanPairs("x"), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { afterRemove, Lru, recentOrder, step, stripMetrics, thumbOrder } from "../order.mjs";
import { CATEGORIES, categoryOf, comboOfKey, groupRows, keyParts, matches } from "../categories.mjs";

test("recentOrder: seçili ilk, sonra son kullanılan, eşitlikte şerit sırası", () => {
  const t = (n, lastAccessed) => ({ n, lastAccessed });
  const a = t("a", 10), b = t("b", 40), c = t("c", 0), e = t("e", 0), f = t("f", 30);
  const list = [a, b, c, e, f];
  assert.deepEqual(recentOrder(list, f).map(x => x.n), ["f", "b", "a", "c", "e"]);
  assert.deepEqual(list.map(x => x.n), ["a", "b", "c", "e", "f"], "girdi değişmez");
});

test("step: tek basışta sarar, basılı tutunca uçta durur", () => {
  assert.equal(step(0, -1, 5), 4);
  assert.equal(step(4, 1, 5), 0);
  assert.equal(step(4, 1, 5, true), 4);
  assert.equal(step(0, -1, 5, true), 0);
  assert.equal(step(1, 1, 5, true), 2);
});

test("afterRemove: vurgu yerinde kalır, sondaysa geri gelir", () => {
  assert.equal(afterRemove(2, 2, 4), 2);
  assert.equal(afterRemove(4, 4, 4), 3);
  assert.equal(afterRemove(3, 1, 4), 2);
  assert.equal(afterRemove(1, 3, 4), 1);
});

test("stripMetrics: en çok 8 kart, şerit pencereye sığar", () => {
  for (const w of [500, 800, 1100, 1400, 1920, 3440]) {
    for (const n of [2, 3, 7, 8, 9, 40]) {
      const m = stripMetrics(n, w);
      assert.ok(m.shown <= Math.min(8, n), `${n}@${w}`);
      assert.ok(m.view + 2 * m.pad <= w - 48 + 1, `${n}@${w}: ${m.view}`);
      assert.ok(m.card >= 148 && m.card <= 236);
    }
  }
  assert.equal(stripMetrics(8, 1920).shown, 8);
  assert.equal(stripMetrics(20, 1920).shown, 7.5);
});

test("thumbOrder: vurgudan dışa, sınırların içinde", () => {
  assert.deepEqual(thumbOrder(1, 4, 1), [1, 2, 0, 3]);
  assert.ok(thumbOrder(50, 100, 7.5).length <= 19);
});

test("Lru: sınırı aşınca en eskiyi bırakır", () => {
  const l = new Lru(2);
  l.set("a", 1); l.set("b", 2);
  l.get("a");
  l.set("c", 3);
  assert.equal(l.get("b"), undefined);
  assert.equal(l.get("a"), 1);
  assert.equal(l.size, 2);
});

test("categoryOf: bilinen ve bilinmeyen kimlikler", () => {
  assert.equal(categoryOf("pinTab"), "sekmeler");
  assert.equal(categoryOf("switcher.next"), "sekmeler");
  assert.equal(categoryOf("webpanels.toggle"), "paneller");
  assert.equal(categoryOf("notes.toggle"), "paneller");
  assert.equal(categoryOf("layout.cycle"), "duzen");
  assert.equal(categoryOf("zen.compact.toggle"), "duzen");
  assert.equal(categoryOf("zen.space.go.x"), "alanlar");
  assert.equal(categoryOf("quit"), "diger");
  const ids = new Set(CATEGORIES.map(c => c.id));
  for (const id of ["reload", "find", "bilinmeyen"]) assert.ok(ids.has(categoryOf(id)));
});

test("keyParts ve comboOfKey", () => {
  assert.deepEqual(keyParts("Ctrl+Shift+Left"), ["Ctrl", "Shift", "←"]);
  assert.deepEqual(keyParts("Ctrl++"), ["Ctrl", "+"]);
  assert.deepEqual(keyParts("Ctrl+/"), ["Ctrl", "/"]);
  assert.equal(comboOfKey({ modifiers: "accel,shift", key: "n" }), "Ctrl+Shift+N");
  assert.equal(comboOfKey({ modifiers: "alt", keycode: "VK_LEFT" }), "Alt+Left");
  assert.equal(comboOfKey({ modifiers: "accel" }), "");
});

test("matches: Türkçe harf, kategori ve tuşla süzer", () => {
  const row = { label: "Sekmeyi çoğalt", catLabel: "Sekmeler", keys: ["Alt+Shift+D"] };
  assert.ok(matches(row, "cogalt"));
  assert.ok(matches(row, "alt+shift+d"));
  assert.ok(matches(row, "SEKME shift"));
  assert.ok(!matches(row, "yazdır"));
});

test("groupRows: boş kategori çıkmaz, sıra sabit", () => {
  const g = groupRows([{ cat: "diger" }, { cat: "sekmeler" }, { cat: "diger" }]);
  assert.deepEqual(g.map(x => [x.id, x.rows.length]), [["sekmeler", 1], ["diger", 2]]);
});

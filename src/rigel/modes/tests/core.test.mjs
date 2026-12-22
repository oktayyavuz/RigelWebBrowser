import test from "node:test";
import assert from "node:assert/strict";
import {
  BASE_ID, BUILTIN, FIELDS, activeRule, cleanMode, cleanRule, drift, effective, mergeModes, msToBoundary, planSwitch, scene, slug, summary, validValue,
} from "../core.mjs";

const mode = id => BUILTIN.find(m => m.id === id);

test("yerleşik kiplerin bütün alanları geçerli", () => {
  for (const m of BUILTIN) for (const [k, v] of Object.entries(m.set)) assert.ok(validValue(k, v), `${m.id}.${k}`);
  assert.deepEqual(mode(BASE_ID).set, {});
});

/** Tercihleri taklit eden küçük depo: null = hiç yazılmamış. */
function world(initial = {}) {
  const cur = Object.fromEntries(Object.keys(FIELDS).map(k => [k, initial[k] ?? null]));
  let base = {};
  return {
    cur,
    go(id) {
      const r = planSwitch(mode(id), base, cur);
      base = r.base;
      Object.assign(cur, r.write);
      return r;
    },
    get base() { return base; },
  };
}

test("kipten çıkınca kullanıcının ayarları birebir geri gelir", () => {
  const w = world({ layout: "dock", bookmarks: "always", theme: "light" });
  const before = { ...w.cur };
  for (const id of ["odak", "arastirma", "izleme", "gelistirme", "iletisim", "odak"]) w.go(id);
  assert.equal(w.cur.layout, "ada");
  w.go(BASE_ID);
  assert.deepEqual(w.cur, before);
  assert.deepEqual(w.base, {});
});

test("kipler arası geçişte önceki kipin alanı ötekine sızmaz", () => {
  const w = world({ layout: "komuta" });
  w.go("odak");
  assert.equal(w.cur.quiet, true);
  w.go("gelistirme");
  assert.equal(w.cur.quiet, null);
  assert.equal(w.cur.compact, false);
});

test("kipin dokunmadığı ayar kip açıkken değişirse kalıcıdır", () => {
  const w = world({ accent: "rigel" });
  w.go("odak");
  w.cur.accent = "green";
  w.go(BASE_ID);
  assert.equal(w.cur.accent, "green");
});

test("aynı kipe yeniden geçmek tabanı bozmaz", () => {
  const w = world({ layout: "klasik" });
  w.go("odak");
  w.cur.compact = false;
  w.go("odak");
  assert.equal(w.cur.compact, true);
  w.go(BASE_ID);
  assert.equal(w.cur.layout, "klasik");
  assert.equal(w.cur.compact, null);
});

test("drift yalnız kipin kendi alanlarına bakar", () => {
  assert.deepEqual(drift(mode("odak"), { ...mode("odak").set, compact: false, theme: "light" }), { compact: false });
  assert.deepEqual(drift(mode(BASE_ID), { layout: "ada" }), {});
});

test("bozuk kayıtlar ayıklanır, yerleşik üstüne yazılır, Günlük değişmez", () => {
  assert.equal(cleanMode({ id: "../x" }), null);
  const m = cleanMode({ id: "a", name: "  ", set: { layout: "yok", compact: "evet", rail: true, kötü: 1 }, panel: "?", focus: 7 });
  assert.deepEqual(m, { id: "a", name: "Adsız kip", note: "", set: { rail: true }, panel: "", focus: 0 });
  const list = mergeModes([{ id: "odak", name: "Yazı", set: { compact: true } }, { id: BASE_ID, set: { layout: "ada" } }, { id: "gece", name: "Gece" }, 5]);
  assert.equal(list.find(x => x.id === "odak").name, "Yazı");
  assert.deepEqual(list[0].set, {});
  assert.equal(list.at(-1).own, true);
  assert.equal(mergeModes("bozuk").length, BUILTIN.length);
});

test("kimlik üretimi Türkçe harfleri çevirir ve çakışmaz", () => {
  assert.equal(slug("Gece Çalışması"), "gece-calismasi");
  assert.equal(slug("Odak"), "odak-2");
  assert.equal(slug("Gece", ["gece", "gece-2"]), "gece-3");
  assert.equal(slug("🌙"), "kip");
});

test("program: gün, saat ve gece yarısını aşan aralık", () => {
  const rules = [
    { mode: "gelistirme", days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" },
    { mode: "izleme", days: [5], from: "22:00", to: "02:00" },
  ].map(cleanRule);
  const at = (d, h, m = 0) => activeRule(rules, new Date(2026, 11, d, h, m)); // 21 Aralık 2026 pazartesi
  assert.equal(at(21, 9), 0);
  assert.equal(at(21, 8, 59), -1);
  assert.equal(at(21, 18), -1);
  assert.equal(at(25, 23), 1);
  assert.equal(at(26, 1, 59), 1);
  assert.equal(at(26, 2), -1);
  assert.equal(at(27, 1), -1);
});

test("program: sonraki sınır ve geçersiz kurallar", () => {
  const r = [cleanRule({ mode: "odak", days: [1], from: "09:00", to: "10:30" })];
  assert.equal(msToBoundary(r, new Date(2026, 11, 21, 8, 59, 30)), 30000);
  assert.equal(msToBoundary(r, new Date(2026, 11, 21, 9, 0, 0)), 90 * 60000);
  assert.equal(msToBoundary([], new Date()), 0);
  for (const bad of [null, {}, { mode: "a", days: [], from: "09:00", to: "10:00" }, { mode: "a", days: [1], from: "25:00", to: "10:00" }, { mode: "a", days: [1], from: "09:00", to: "09:00" }]) {
    assert.equal(cleanRule(bad), null);
  }
});

test("minyatürde parçalar çerçevenin içinde kalır ve sayfa hep görünür", () => {
  for (const layout of FIELDS.layout.values) for (const compact of [true, false]) for (const rail of [true, false]) {
    for (const bookmarks of FIELDS.bookmarks.values) for (const panel of ["", "none", "notes", "web"]) {
      const s = scene({ layout, compact, rail, bookmarks }, panel);
      for (const [name, r] of Object.entries(s)) {
        if (!r) continue;
        assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 100.001 && r.y + r.h <= 100.001, `${layout} ${name}`);
      }
      assert.ok(s.page.w > 40 && s.page.h > 60);
      assert.equal(Object.keys(s).length, 9);
    }
  }
});

test("özet yalnız değişenleri söyler", () => {
  assert.deepEqual(summary(mode(BASE_ID)), []);
  assert.ok(summary(mode("odak")).includes("Bildirimler sessiz"));
  assert.equal(effective(mode("odak"), { theme: "light" }).theme, "light");
});

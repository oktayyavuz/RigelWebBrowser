import test from "node:test";
import assert from "node:assert/strict";
import { fold, rank, score } from "../fuzzy.mjs";

const names = (q, list) => rank(q, list, (x) => [x]);

test("Türkçe duyarsız katlama", () => {
  assert.equal(fold("İÇERİK Şığ ÖĞÜN"), "icerik sig ogun");
  assert.equal(fold("INCH"), "inch");
  assert.equal(fold(null), "");
  assert.ok(score("sekme uyut", "Sekmeyi uyut"));
  assert.ok(score("SIFIRLA", "Yakınlaştırmayı sıfırla"));
  assert.ok(score("cevir", "Sayfayı çevir: Türkçe"));
});

test("sıra: tam, başlangıç, sözcük başı, içinde, ek metin, alt dizi", () => {
  const s = [
    score("ses", "ses"), score("ses", "Sesi kapat"), score("ses", "Sekmenin sesi"), score("ses", "Kasesi"),
    score("ses", "Radyo", "https://ses.example"), score("ses", "Sekme sırası"),
  ];
  for (let i = 1; i < s.length; i++) assert.ok(s[i - 1] > s[i] && s[i] > 0, `${i}: ${s}`);
  assert.deepEqual(names("yenile", ["Önbelleği atlayarak yenile", "Yenile"]), ["Yenile", "Önbelleği atlayarak yenile"]);
});

test("alt dizi: sözcük başından, dağılmadan", () => {
  assert.ok(score("yskm", "Yeni sekme"));
  assert.ok(score("gzpn", "Yeni gizli pencere"));
  assert.equal(score("yn", "Yan panel yenile".replace(/yan/i, "Y a n")), 0, "iki harf alt dizi sayılmaz");
  assert.equal(score("kedi", "Kısayollar ve ekran düzeni için ayrıntılı bilgi"), 0);
  assert.equal(score("eni", "Yemek listesi"), 0);
  assert.deepEqual(names("yskm", ["Kapsayıcıda yeni sekme", "Yeni sekme"]), ["Yeni sekme", "Kapsayıcıda yeni sekme"]);
});

test("çok sözcük: hepsi geçmeli, sırası serbest", () => {
  assert.ok(score("kapat sekme", "Sekmeyi kapat"));
  assert.ok(score("github rigel", "Rigel deposu", "https://github.com/x"));
  assert.equal(score("kapat elma", "Sekmeyi kapat"), 0);
});

test("eşit puanda özgün sıra, boş sorguda hepsi", () => {
  assert.deepEqual(names("sekme", ["Sekme b", "Sekme a"]), ["Sekme b", "Sekme a"]);
  assert.deepEqual(names("  ", ["b", "a"]), ["b", "a"]);
});

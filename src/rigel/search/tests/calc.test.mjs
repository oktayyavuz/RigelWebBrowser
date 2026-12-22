import test from "node:test";
import assert from "node:assert/strict";
import { calculate, formatNumber, parseNumber } from "../calc.mjs";

const plain = (s) => calculate(s)?.plain ?? null;
const strong = (s, want) => {
  const r = calculate(s);
  assert.ok(r, `${s}: sonuç yok`);
  assert.equal(r.plain, want, s);
  assert.equal(r.weak, false, `${s}: ilk satır olmalı`);
};

test("dört işlem, öncelik, üs, kalan", () => {
  strong("2+3*4", "14");
  strong("(2+3)*4", "20");
  strong("2^3^2", "512");
  strong("-2^2+1", "-3");
  strong("2^-1", "0,5");
  strong("2**10", "1024");
  strong("17 % 5", "2");
  strong("17%5", "2");
  strong("10 - 4 - 3", "3");
  strong("24 / 7", "3,4285714286");
  strong("2024 - 1990", "34");
  strong("8 × 7 ÷ 2", "28");
  strong("3--2", "5");
  strong("5+3=", "8");
});

test("ondalık: virgül ve nokta; sonuç girdinin ayırıcısını izler", () => {
  strong("1,5+2", "3,5");
  strong("1.5+2", "3.5");
  strong("0,1+0,2", "0,3");
  strong("1.234,5 + 1", "1235,5");
  strong("1,234.5 + 1", "1235.5");
  strong("1.234.567 + 1", "1234568");
  strong("10/3+0", "3,3333333333");
  strong(",5*4", "2");
});

test("yüzde", () => {
  for (const s of ["240'ın %18'i", "240’ın %18’i", "240 ın %18 i", "240'in yüzde 18'i", "%18 of 240", "18% of 240"]) strong(s, "43,2");
  strong("50'nin %20'si", "10");
  strong("%20 of 50", "10");
  strong("50 + %20", "60");
  strong("50 + 20%", "60");
  strong("50 - %20", "40");
  strong("50 * %20", "10");
  strong("100 + 50 + %10", "165");
  strong("240'ın %18'i + 5", "48,2");
  for (const s of ["%20", "20%", "50 %20", "20% 50", "%50 indirim", "%20 + %30"]) assert.equal(plain(s), null, s);
});

test("sqrt ve pi", () => {
  strong("sqrt(16)", "4");
  strong("karekök 81", "9");
  strong("√(9+16)", "5");
  strong("2*sqrt(2)^2", "4");
  strong("2pi", "6,2831853072");
  strong("π*2", "6,2831853072");
});

test("hesap olmayanlar", () => {
  const no = [
    "", " ", "5", "-5", "2024", "3d", "1.1.1.1", "192.168.1.1/24", "10.0.0.0/8", "192.168.100.200", "192.168.100.200/24", "22.12.2024", "22/12/2024",
    "2024-12-22", "22 / 12 / 2024", "12/2024", "2024-12", "2024-2025", "0532-123-45-67", "0532 123 45 67", "+90 532 123 45 67",
    "+905321234567", "(212) 555-1234", "localhost:3000", "example.com/2+2", "https://a.b/1+1", "c++", "g++ -O2", "4x4", "1920x1080", "16:9",
    "kedi + köpek", "5+", "*5", "(2+3", "2+3)", "()", "5/0", "sqrt(-1)", "1,2,3", "1e5", "alert(1)", "1+constructor", "5!", "B-52", "pi 4",
  ];
  for (const s of no) assert.equal(plain(s), null, s);
});

test("belirsizler zayıf: ilk satır olmaz, '=' ile kesinleşir", () => {
  for (const s of ["24/7", "7/24", "9/11", "9-5", "555-1234", "3-0", "4 x 4", "pi", "3(4)"]) assert.equal(calculate(s)?.weak, true, s);
  strong("=24/7", "3,4285714286");
  strong("= 12/2024*2024", "12");
});

test("uzun ve derin girdi", () => {
  assert.equal(plain("1+".repeat(200) + "1"), null);
  assert.equal(plain("(".repeat(70) + "1+1" + ")".repeat(70)), "2");
  assert.equal(plain("9^9^9"), null);
});

test("okunuş ve gösterim", () => {
  assert.equal(calculate("1.500 + 250").plain, "1750");
  assert.equal(calculate("1.50 + 250").plain, "251.5");
  assert.equal(calculate("0.125 * 8").plain, "1");
  assert.equal(calculate("1,500 + 250").plain, "251,5");
  assert.equal(calculate("240'ın %18'i").expr, "240 × %18");
  assert.equal(calculate("-3*(2+1)").expr, "−3 × (2 + 1)");
  assert.equal(calculate("1200+34").text, "1\u202f234");
  assert.deepEqual(formatNumber(2 ** 64), { text: "1,844674407 × 10^19", plain: "1,844674407e19" });
  assert.equal(formatNumber(-0.00001234).plain, "-0,00001234");
  assert.equal(formatNumber(1234567890123.4).plain, "1234567890123,4");
  assert.equal(formatNumber(-0).plain, "0");
});

test("parseNumber", () => {
  assert.equal(parseNumber("1.234.567,8").value, 1234567.8);
  assert.equal(parseNumber("0,5").value, 0.5);
  for (const s of ["007", "1.1.1.1", "12.34.56", "1,2,3", "5,"]) assert.equal(parseNumber(s), null, s);
});

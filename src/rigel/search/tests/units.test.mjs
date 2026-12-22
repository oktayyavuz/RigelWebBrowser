import test from "node:test";
import assert from "node:assert/strict";
import { convertUnits } from "../units.mjs";

const plain = (s) => convertUnits(s)?.plain ?? null;

test("istenen örnekler", () => {
  assert.equal(convertUnits("5 km mil").text, "3,106856 mil");
  assert.equal(convertUnits("10 inç cm").text, "25,4 cm");
  assert.equal(convertUnits("72 f c").text, "22,22222 °C");
  assert.equal(convertUnits("3 gb mb").text, "3\u202f000 MB");
  assert.equal(convertUnits("3 gb mb").note, "1024 tabanında 3\u202f072");
  assert.equal(convertUnits("90 dk saat").text, "1,5 saat");
  assert.equal(plain("2 lb kg"), "0,907185");
  assert.equal(convertUnits("100 km/h mph").text, "62,13712 mph");
});

test("yazılış çeşitleri", () => {
  for (const s of ["5km mil", "5 KM MİL", "5 km to miles", "5 km kaç mil", "5 km kaç mil eder?", "5 kilometre mile", "5 km'yi mil'e çevir", "5 km = mil"])
    assert.equal(plain(s), "3,106856", s);
  assert.equal(plain("10 in cm"), "25,4");
  assert.equal(plain("25.4 cm in"), "10");
  assert.equal(plain("25.4 cm in in"), "10");
  assert.equal(plain("5 deniz mili km"), "9,26");
  assert.equal(plain("20 m² ft2"), "215,2782");
  assert.equal(plain("-40 °C °F"), "-40");
  assert.equal(plain("0 k c"), "-273,15");
  assert.equal(plain("100 mbps mb/s"), "12,5");
  assert.equal(plain("1.5 saat dk"), "90");
  assert.equal(plain("36 km / sa m/s"), "10");
  assert.equal(plain("2 yıl gün"), "730");
});

test("dönüştürme olmayanlar", () => {
  for (const s of ["", "5 km", "km mil", "5 km km", "5 km kg", "5 elma armut", "2024", "3d", "5 usd tl", "10 dolar euro", "-5 km mil", "-300 c f",
    "5 km uzaklıkta mil", "1.1.1.1 km mil", "7 gün", "2 saat uyku", "constructor", "5 constructor toString"]) assert.equal(plain(s), null, s);
});

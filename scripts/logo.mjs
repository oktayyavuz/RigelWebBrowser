#!/usr/bin/env node
// Logonun bütün dosyalarını src/rigel/theme/logo.mjs içindeki çizimden üretir. Gereken: rsvg-convert.
//   node scripts/logo.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { logoIci, logoTekRenk } from "../src/rigel/theme/logo.mjs";

const KOK = path.resolve(import.meta.dirname, "..");
const yol = (...p) => path.join(KOK, ...p);
const MARKA = "src/rigel/branding/content";
const svg = (ic, boy, ek = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${boy}" height="${boy}" viewBox="0 0 32 32" fill="none"${ek}>${ic.replace(/ class="[^"]*"/g, "")}</svg>\n`;
const buyuk = "<title>Rigel</title>" + logoIci("r"), kucuk = "<title>Rigel</title>" + logoIci("r", { kucuk: true });

const gecici = mkdtempSync(path.join(tmpdir(), "rigel-logo-"));
try {
  writeFileSync(yol("design/logo.svg"), svg(buyuk, 512));
  writeFileSync(yol("src/rigel/theme/logo.svg"), svg(kucuk, 32));
  writeFileSync(yol(MARKA, "about-logo.svg"), svg(buyuk, 512));
  writeFileSync(yol(MARKA, "illustration.svg"), svg(buyuk, 512, ' opacity="0.85"'));
  writeFileSync(yol(MARKA, "glyph.svg"), "<!-- Rigel logosunun tek renkli hali. Firefox'un context-fill glifleri yerine geçer. -->\n" + svg(logoTekRenk(), 16));

  const png = (boy, hedef) => execFileSync("rsvg-convert", ["-w", boy, "-h", boy, yol(boy <= 32 ? "src/rigel/theme/logo.svg" : "design/logo.svg"), "-o", hedef]);
  for (const b of [16, 32, 48, 64, 128]) png(b, yol(MARKA, `icon${b}.png`));
  png(512, yol("design/logo.png"));
  for (const ad of ["about", "about-logo", "about-logo-private"]) png(192, yol(MARKA, ad + ".png"));
  for (const ad of ["about-logo", "about-logo-private"]) png(384, yol(MARKA, ad + "@2x.png"));

  // .ico: PNG'ler olduğu gibi gömülür (Windows Vista ve sonrası okur), dosya küçük kalır.
  const boylar = [16, 24, 32, 48, 64, 128, 256];
  const veri = boylar.map(b => { const f = path.join(gecici, b + ".png"); png(b, f); return readFileSync(f); });
  const bas = Buffer.alloc(6 + 16 * boylar.length);
  bas.writeUInt16LE(1, 2);
  bas.writeUInt16LE(boylar.length, 4);
  let konum = bas.length;
  boylar.forEach((b, i) => {
    const o = 6 + 16 * i;
    bas[o] = bas[o + 1] = b % 256;
    bas.writeUInt16LE(1, o + 4);
    bas.writeUInt16LE(32, o + 6);
    bas.writeUInt32LE(veri[i].length, o + 8);
    bas.writeUInt32LE(konum, o + 12);
    konum += veri[i].length;
  });
  writeFileSync(yol("packaging/windows/rigel.ico"), Buffer.concat([bas, ...veri]));
} finally {
  rmSync(gecici, { recursive: true, force: true });
}
console.log("Logo dosyaları üretildi.");

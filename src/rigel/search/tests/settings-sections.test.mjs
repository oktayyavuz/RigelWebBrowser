import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SETTINGS_SECTIONS } from "../../palette/sections.mjs";

const SRC = "pages/settings/sections.mjs";
const text = fs.readFileSync(new URL(`../../${SRC}`, import.meta.url), "utf8");
const block = /export const SECTIONS = \[([\s\S]*?)\n\];/.exec(text)?.[1] ?? "";
const page = new Map([...block.matchAll(/^\s*\{\s*id: "([^"]+)".*?\btitle: "([^"]+)"/gm)].map((m) => [m[1], m[2]]));

test("paletteki ayar bölümleri ayarlar sayfasıyla aynı", () => {
  assert.ok(page.size > 0, `${SRC} içinde SECTIONS dizisi okunamadı (biçimi değişmiş olabilir)`);
  const ours = new Map(SETTINGS_SECTIONS.map((s) => [s.id, s.title]));
  assert.equal(ours.size, SETTINGS_SECTIONS.length, "palette/sections.mjs: yinelenen kimlik");
  const wrong = [];
  for (const [id, title] of ours) {
    if (!page.has(id)) wrong.push(`"${id}" (${title}) palette var, ${SRC} içinde yok`);
    else if (page.get(id) !== title) wrong.push(`"${id}" başlığı farklı: palette "${title}", sayfada "${page.get(id)}"`);
  }
  for (const [id, title] of page) if (!ours.has(id)) wrong.push(`"${id}" (${title}) ayarlar sayfasında var, palette/sections.mjs içinde yok`);
  assert.deepEqual(wrong, [], wrong.join("\n"));
});

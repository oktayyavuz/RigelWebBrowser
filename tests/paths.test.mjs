// Firefox yükseltmelerinde sessiz kırılmayı yakalar: her modül derlenmeli ve kullanılan her Firefox yolu omni.ja'da bulunmalı.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { FIREFOX, SRC } from "./lib/profile.mjs";

const files = fs.readdirSync(SRC, { recursive: true }).map(f => path.join(SRC, f)).filter(f => f.endsWith(".mjs"));

test("tüm modüllerin sözdizimi geçerli", () => {
  const bad = files.filter(f => spawnSync(process.execPath, ["--check", f]).status !== 0).map(f => path.relative(SRC, f));
  assert.deepEqual(bad, []);
});

test("kullanılan Firefox modülleri bu sürümde var", { skip: !fs.existsSync(path.join(FIREFOX, "omni.ja")) }, () => {
  const has = new Set();
  // unzip, omni.ja'nın sıkıştırma düzeni için uyarı koduyla çıkar; liste yine de tamdır.
  for (const j of ["omni.ja", "browser/omni.ja"]) for (const l of spawnSync("unzip", ["-Z1", path.join(FIREFOX, j)], { maxBuffer: 1e8 }).stdout.toString().split("\n")) has.add(l);
  const miss = new Set();
  for (const f of files) {
    for (const [u, scheme, rest] of fs.readFileSync(f, "utf8").matchAll(/\b(resource:\/\/\/|resource:\/\/gre\/|moz-src:\/\/\/)([\w/.-]+\.sys\.mjs)/g)) {
      if (!has.has(scheme.startsWith("moz-src") ? `moz-src/${rest}` : rest)) miss.add(`${path.relative(SRC, f)}: ${u}`);
    }
  }
  assert.deepEqual([...miss], []);
});

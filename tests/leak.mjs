// Bellek sızıntısı testi. Her senaryoyu N ve sonra yine N kez çalıştırır; ikinci turda büyüme sürüyorsa sızıntıdır.
// Marionette kullanılmaz: o, kapatılan pencereleri kendisi tutup yanlış sonuç verir.
//   node tests/leak.mjs [senaryo,senaryo…] [--layout=ada] [--kosut=2]
// Senaryolar ayrı profillerde koşut çalışır; boşta CPU ölçümü tek başına, en sonda.
import path from "node:path";
import { makeProfile, runToEnd, ROOT } from "./lib/profile.mjs";

const args = process.argv.slice(2);
const layout = args.find(a => a.startsWith("--layout="))?.slice(9) ?? "ada";
const only = args.find(a => !a.startsWith("--"));
const names = only ? only.split(",") : ["windows", "windowsPrivate", "tabs", "layouts", "settings", "pages", "palette", "drawers", "webpanels", "mods", "modes", "modePicker", "notes", "guide", "switcher", "split", "idle"];

const width = Math.max(1, Number(args.find(a => a.startsWith("--kosut="))?.slice(8) ?? 2));

let bad = 0;
async function measure(name) {
  const profile = makeProfile(`leak-${name}`, { prefs: { "rigel.layout": layout }, script: path.join(ROOT, "tests/lib/leak.uc.mjs") });
  const out = await runToEnd(profile, { env: { RIGEL_LEAK: name } });
  const line = out.split("\n").find(l => l.startsWith("[OLC] "));
  if (!line) { console.log(`✗ ${name}: sonuç yok\n${out.slice(-1500)}`); bad++; return; }
  const r = JSON.parse(line.slice(6));
  if (r.error) { console.log(`✗ ${name}: ${r.error}`); bad++; return; }
  if (name === "idle") { console.log(`• boşta CPU: %${r.cpu}  (${r.detail})`); return; }
  const leak = r.detached > 300 || r.grow2 > 600;
  if (leak) bad++;
  console.log(`${leak ? "✗" : "✓"} ${name.padEnd(15)} kopuk ${String(r.detached).padStart(6)} KB   1. tur ${String(r.grow1).padStart(6)} KB   2. tur ${String(r.grow2).padStart(6)} KB   DOM ${r.dom}`);
}
const line = names.filter(n => n !== "idle");
await Promise.all(Array.from({ length: Math.min(width, line.length) }, async () => { while (line.length) await measure(line.shift()); }));
if (names.includes("idle")) await measure("idle");
process.exit(bad ? 1 : 0);

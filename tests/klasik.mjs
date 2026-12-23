// Klasik düzen: + düğmesi, öneri kartları ve eski mod kopyasının yenilenmesi. OUT=<klasör> ile görüntü alır.
import fs from "node:fs";
import path from "node:path";
import { launch } from "./lib/marionette.mjs";
const ROOT = path.join(import.meta.dirname, "..");
const STORE = path.join(ROOT, "src/rigel/mods/store/quick-grid");
const profile = path.join(ROOT, "proto/profile-e2e-klasik");
fs.rmSync(profile, { recursive: true, force: true });
const yaz = (id, store) => {
  const d = path.join(profile, "rigel-mods", id);
  fs.mkdirSync(d, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(STORE, "mod.json"), "utf8"));
  fs.writeFileSync(path.join(d, "mod.json"), JSON.stringify({ ...m, id, version: "1.0.0", store: { id, version: "1.0.0", origin: "bundled", source: "", ...store } }));
  fs.writeFileSync(path.join(d, "chrome.css"), "/* eski */");
};
yaz("quick-grid"); yaz("tab-numbers", { edited: true });
const r = await launch({ name: "klasik", keep: true, width: 1300, height: 760, prefs: {
  "rigel.layout": "klasik", "rigel.mods.enabled": '["quick-grid"]', "privacy.userContext.newTabContainerOnLeftClick.enabled": true } });
let bad = 0;
const check = (n, ok, info) => { if (!ok) bad++; console.log(ok ? "✓" : "✗", n, ok ? "" : JSON.stringify(info)); };
try {
  const o = await r.run(async () => {
    const w = ms => new Promise(f => setTimeout(f, ms)); document.documentElement.removeAttribute("remotecontrol");
    const o = {}, b = gBrowser.tabContainer.newTabButton, open = () => [...document.querySelectorAll("menupopup")].filter(p => p.state === "open");
    const { left, top, width, height } = b.getBoundingClientRect(), n = gBrowser.tabs.length;
    for (const t of ["mousemove", "mousedown", "mouseup"]) window.synthesizeMouseEvent(t, left + width / 2, top + height / 2, { button: 0, clickCount: t === "mousemove" ? 0 : 1 }, {});
    await w(900); o.plus = [gBrowser.tabs.length - n, open().length];
    for (const p of open()) p.hidePopup();
    const read = async (id, f) => IOUtils.readUTF8(PathUtils.join(PathUtils.profileDir, "rigel-mods", id, f));
    o.yeni = JSON.parse(await read("quick-grid", "mod.json")).version; o.duzenli = await read("tab-numbers", "chrome.css");
    gURLBar.focus(); gURLBar.startQuery({ searchString: "", allowAutofill: false }); await w(1200);
    const rows = [...document.querySelectorAll("#urlbar .urlbarView-row")];
    rows.forEach((e, i) => e.setAttribute("type", ["switchtab", "history", "bookmark"][i % 3])); await w(200);
    o.kart = rows.map(e => [getComputedStyle(e.querySelector(".urlbarView-favicon")).maskImage, getComputedStyle(e.querySelector(".urlbarView-row-inner")).maskImage,
      Math.round(e.querySelector(".urlbarView-title").getBoundingClientRect().width / e.querySelector(".urlbarView-row-body").getBoundingClientRect().width * 100)]);
    return o;
  });
  if (process.env.OUT) await r.shot(`${process.env.OUT}/klasik.png`);
  check("+ düğmesi doğrudan sekme açar, menü çıkmaz", o.plus[0] === 1 && o.plus[1] === 0, o.plus);
  check("paketle gelen eski mod yenilenir", o.yeni === JSON.parse(fs.readFileSync(path.join(STORE, "mod.json"), "utf8")).version, o.yeni);
  check("elle düzenlenen mod olduğu gibi kalır", o.duzenli === "/* eski */", o.duzenli);
  check("öneri kartlarında simge kesilmez, ad karta sığar", o.kart.length > 0 && o.kart.every(k => k[0] === "none" && k[1] === "none" && k[2] > 90), o.kart);
} finally { await r.close(); }
process.exit(bad ? 1 : 0);

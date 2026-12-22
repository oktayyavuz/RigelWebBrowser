// Sekme geçişi, kısayol kılavuzu ve not paneli, gerçek pencerede. OUT=<klasör> ile görüntü alır.
import { launch } from "./lib/marionette.mjs";
const OUT = process.env.OUT;
const r = await launch({ name: "panels", width: 1360, height: 850, prefs: { "rigel.layout": "komuta", "rigel.theme": process.env.TEMA ?? "dark" } });
let bad = 0;
const check = (name, ok, info) => { if (!ok) bad++; console.log(ok ? "✓" : "✗", name, ok ? "" : JSON.stringify(info)); };
const shot = async n => { if (OUT) await r.shot(`${OUT}/${n}.png`); };
try {
  await r.run(async () => {
    document.documentElement.removeAttribute("remotecontrol");
    window.w = ms => new Promise(f => setTimeout(f, ms));
    window.__e = [];
    Services.console.registerListener({ observe(m) { try { const e = m.QueryInterface(Ci.nsIScriptError); if (!(e.flags & 1)) __e.push(`${e.sourceName}:${e.lineNumber} ${e.errorMessage}`); } catch {} } });
    window.ev = (t, key, o = {}) => window.dispatchEvent(new KeyboardEvent(t, { key, bubbles: true, cancelable: true, ...o }));
    for (const [t, c] of [["Orion", "#24466e"], ["Betelgeuse", "#7a3b2e"], ["Bellatrix", "#2d5b52"], ["Saiph", "#5b4a78"]]) gBrowser.selectedTab = gBrowser.addTrustedTab(`data:text/html,<title>${t}</title><body style="background:${encodeURIComponent(c)};color:white;font:60px sans-serif;padding:60px">${t}`);
    await w(900);
  });
  const sw = await r.run(async () => {
    const o = { ilk: gBrowser.selectedTab.label };
    ev("keydown", "Tab", { ctrlKey: true }); ev("keyup", "Control"); await w(150); o.hizli = gBrowser.selectedTab.label; o.serit = !!document.getElementById("rigel-switcher");
    ev("keydown", "Tab", { ctrlKey: true }); await w(1100); o.gorunur = !!document.getElementById("rigel-switcher"); o.resim = document.querySelectorAll("#rigel-switcher canvas").length;
    return o;
  });
  await shot("gecis");
  Object.assign(sw, await r.run(async () => { ev("keydown", "Escape", { ctrlKey: true }); await w(100); return { esc: [gBrowser.selectedTab.label, !!document.getElementById("rigel-switcher")] }; }));
  check("hızlı Ctrl+Tab bir öncekine geçer, şerit çıkmaz", sw.hizli === "Bellatrix" && !sw.serit, sw);
  check("basılı tutunca küçük resimli şerit", sw.gorunur && sw.resim > 0, sw);
  check("Esc vazgeçer", sw.esc[0] === sw.hizli && !sw.esc[1], sw);

  const g = await r.run(async () => { Rigel.guide.open(); await w(400); return { acik: Rigel.guide.isOpen(), kip: document.documentElement.textContent.includes("Çalışma kipi seç") }; });
  await shot("kilavuz");
  check("kılavuz açılır, kip kısayolu içinde", g.acik && g.kip, g);

  const n = await r.run(async () => {
    Rigel.guide.close();
    const full = () => gBrowser.selectedBrowser.getBoundingClientRect().width;
    Rigel.modes.apply("arastirma"); await w(1300); const o = { acik: Rigel.notes.isOpen(), en: full() };
    const { Notes } = ChromeUtils.importESModule("chrome://userscripts/content/notes/store.sys.mjs"); await Notes.ready;
    const t = gBrowser.selectedTab; o.say = Notes.notebooks().length;
    o.sakla = document.querySelector("#rigel-ctx-note")?.hidden; return o;
  });
  await shot("arastirma");
  Object.assign(n, await r.run(async () => {
    Rigel.modes.apply("gunluk"); await w(1200); const o = { kapandi: !Rigel.notes.isOpen(), sonra: gBrowser.selectedBrowser.getBoundingClientRect().width };
    const p = OpenBrowserWindow({ private: true }); await w(3500);
    const m = p.document.getElementById("contentAreaContextMenu"); const it = p.document.getElementById("rigel-ctx-note");
    p.gContextMenu = { isContentSelected: true, selectionInfo: { fullText: "gizli metin" } };
    m.dispatchEvent(new p.Event("popupshowing", { bubbles: true })); o.gizliMenu = it.hidden; p.close();
    window.gContextMenu = { isContentSelected: true, selectionInfo: { fullText: "metin" } };
    document.getElementById("contentAreaContextMenu").dispatchEvent(new Event("popupshowing", { bubbles: true })); o.acikMenu = !document.getElementById("rigel-ctx-note").hidden; window.gContextMenu = null;
    return o;
  }));
  check("Araştırma kipi not panelini açar, Günlük kapatır", n.acik && n.kapandi && n.sonra > n.en, n);
  check("alıntı menüsü açık pencerede var, gizli pencerede yok", n.acikMenu && n.gizliMenu, n);
  const errs = await r.run(() => [...new Set(__e)].filter(e => /rigel|userscripts/i.test(e)));
  check("konsol hatası yok", !errs.length, errs);
} finally { await r.close(); }
process.exit(bad ? 1 : 0);

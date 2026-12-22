// Duman testi: her düzende her komut kaydı, sayfalar ve temel parçalar hatasız çalışıyor mu? Konsol hatalarını toplar.
import { launch } from "./lib/marionette.mjs";
const OUT = process.env.OUT;
const r = await launch({ name: "smoke", prefs: { "rigel.layout": "ada" } });
let bad = 0;
try {
  await r.run(() => {
    window.__errs = [];
    const L = { observe(m) { try { const e = m.QueryInterface(Ci.nsIScriptError); if (!(e.flags & 1)) __errs.push(`${e.sourceName}:${e.lineNumber} ${e.errorMessage}`); } catch {} } };
    Services.console.registerListener(L);
    document.documentElement.removeAttribute("remotecontrol");
  });
  for (const l of ["ada", "dock", "komuta", "yanpanel", "klasik"]) {
    await r.run(async l => { await Rigel.layout.set(l); }, l);
    await r.sleep(700);
    if (OUT) await r.shot(`${OUT}/duzen-${l}.png`);
  }
  const pages = await r.run(async () => {
    const out = {};
    for (const p of ["newtab/newtab.html", "settings/settings.html", "library/library.html", "store/store.html", "welcome/welcome.html"]) {
      const t = gBrowser.addTrustedTab("chrome://rigel/content/" + p, { inBackground: false });
      await new Promise(r => setTimeout(r, 900));
      out[p] = t.linkedBrowser.contentDocument?.body?.innerText?.length ?? 0;
      gBrowser.removeTab(t, { animate: false });
    }
    return out;
  });
  for (const [p, n] of Object.entries(pages)) { const ok = n > 5; if (!ok) bad++; console.log(ok ? "✓" : "✗", p, n); }
  const errs = await r.run(() => [...new Set(__errs)].filter(e => /rigel|userscripts|userchrome/i.test(e)));
  console.log("Rigel kaynaklı konsol hataları:", errs.length); for (const e of errs) console.log("  ✗", e);
  bad += errs.length;
} finally { await r.close(); }
const miss = [...new Set(r.log().split("\n").filter(l => /Missing chrome|yüklenemedi|hatası|kaydedilemedi/.test(l)))];
for (const m of miss) console.log("  ✗", m);
process.exit(bad + miss.length ? 1 : 0);

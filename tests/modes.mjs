// Çalışma kipleri ve yan yana görünüm, gerçek pencerede: seçici tuşları, dönüş, sapma, program, alan bağı, sessiz bildirim.
import { launch } from "./lib/marionette.mjs";
const r = await launch({ name: "modes", width: 1280, height: 800, prefs: { "rigel.layout": "komuta" } });
let bad = 0;
const check = (name, ok, info) => { if (!ok) bad++; console.log(ok ? "✓" : "✗", name, ok ? "" : JSON.stringify(info)); };
try {
  await r.run(() => {
    window.w = ms => new Promise(f => setTimeout(f, ms));
    window.S = Rigel.modes.store;
    window.key = k => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });
  const out = await r.run(async () => {
    const o = {};
    const before = JSON.stringify(S.current());
    Rigel.commands.run("mode.picker"); await w(80);
    o.acik = Rigel.modes.isOpen();
    key("ArrowDown"); key("Enter"); await w(900);
    o.tus = [S.activeId(), Rigel.modes.isOpen(), document.documentElement.getAttribute("data-rigel-layout")];
    Services.prefs.setBoolPref("rigel.compact", false);
    o.sapma = S.drift(); S.keepDrift(); o.kayit = [S.get("odak").set.compact, S.drift()];
    S.remove("odak"); o.ilkhal = S.get("odak").set.compact;
    Rigel.modes.apply("gunluk"); await w(900);
    o.donus = JSON.stringify(S.current()) === before;
    const m = S.create("Gece okuması"); o.yeni = [m.id, !!Rigel.commands.list().find(c => c.id === "mode." + m.id)];
    S.remove(m.id); o.silindi = !S.get(m.id);

    const now = new Date(); const hm = d => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const rule = { mode: "gelistirme", days: [0, 1, 2, 3, 4, 5, 6], from: hm(new Date(now - 3600e3)), to: hm(new Date(+now + 3600e3)) };
    S.setSchedule([rule]); o.program = [S.activeId(), S.source()];
    S.apply("izleme"); S.tick(); o.elle = S.activeId();
    S.apply("gelistirme", { source: "schedule" }); S.setSchedule([]); o.programBitti = S.activeId(); await w(900);

    const a = Rigel.spaces.list()[0].id; Rigel.spaces.create({ name: "İş", icon: "💼" }); await w(300);
    const b = Rigel.spaces.list().at(-1).id; S.bindSpace(b, "arastirma");
    Rigel.spaces.switchTo(a); await w(200); Rigel.spaces.switchTo(b); await w(900); o.alan = [S.activeId(), S.source() === "space:" + b];
    Rigel.spaces.switchTo(a); await w(900); o.alanCikis = S.activeId();

    const alerts = Cc["@mozilla.org/alerts-service;1"].getService(Ci.nsIAlertsService);
    const send = () => { let done = false; const n = Cc["@mozilla.org/alert-notification;1"].createInstance(Ci.nsIAlertNotification);
      n.initWithObject({ name: "t", title: "t", text: "t", cookie: "", principal: Services.scriptSecurityManager.createContentPrincipal(Services.io.newURI("https://example.com"), {}) });
      try { alerts.showAlert(n, { observe: (_s, t) => { if (t === "alertfinished") done = true; } }); } catch {} return done; };
    Services.prefs.setBoolPref("rigel.notifications.quiet", true); o.sessiz = send(); Services.prefs.clearUserPref("rigel.notifications.quiet");

    Services.prefs.setStringPref("rigel.split.pairs", JSON.stringify([{ id: "p1", name: "İkili", urls: ["http://localhost:9/a", "http://localhost:9/b"], ratio: 67 }]));
    o.komut = !!Rigel.commands.list().find(c => c.id === "split.open.p1");
    Rigel.commands.run("split.open.p1"); await w(900);
    const p = gBrowser.selectedTab.splitview?.panels.map(x => x.getBoundingClientRect().width) ?? []; o.ikili = Math.round(100 * p[0] / (p[0] + p[1]));
    const priv = await import("chrome://userscripts/content/webapps/api.mjs");
    o.gizliKurulum = priv.whyNot({ linkedBrowser: { currentURI: Services.io.newURI("https://example.com") }, documentGlobal: { PrivateBrowsingUtils: { isWindowPrivate: () => true } } });
    return o;
  });
  check("seçici açılır", out.acik, out);
  check("ok ve Enter kipe geçirir", out.tus[0] === "odak" && !out.tus[1] && out.tus[2] === "ada", out.tus);
  check("sapma görülür, kaydedilir, ilk hale döner", out.sapma.compact === false && out.kayit[0] === false && out.ilkhal === true, [out.sapma, out.kayit, out.ilkhal]);
  check("Günlük ayarları aynen geri gelir", out.donus, out);
  check("yeni kip ve komutu", out.yeni[0] === "gece-okumasi" && out.yeni[1] && out.silindi, out.yeni);
  check("program açar, elle seçim durur, program bitince döner", out.program[0] === "gelistirme" && out.elle === "izleme" && out.programBitti === "gunluk", [out.program, out.elle, out.programBitti]);
  check("alan kipi açar ve kapatır", out.alan[0] === "arastirma" && out.alan[1] && out.alanCikis === "gunluk", [out.alan, out.alanCikis]);
  check("sessizde site bildirimi gösterilmez", out.sessiz, out.sessiz);
  check("kayıtlı ikili oranıyla açılır", out.komut && Math.abs(out.ikili - 67) <= 1, [out.komut, out.ikili]);
  check("gizli pencereden uygulama kurulamaz", /Gizli/.test(out.gizliKurulum), out.gizliKurulum);
} finally { await r.close(); }
process.exit(bad ? 1 : 0);

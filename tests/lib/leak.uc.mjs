// ==UserScript==
// @name           Sızıntı ölçümü (yalnız test)
// ==/UserScript==
const MODE = Services.env.get("RIGEL_LEAK");
const wait = ms => new Promise(r => setTimeout(r, ms));

async function usage() {
  const mm = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
  for (let i = 0; i < 4; i++) { await new Promise(ok => mm.minimizeMemoryUsage(ok)); await wait(250); }
  let detached = 0, live = 0;
  await new Promise(ok => mm.getReports((p, path, k, u, amount) => {
    if (p) return;
    if (path.startsWith("explicit/window-objects/top(none)")) detached += amount;
    else if (path.startsWith("explicit/window-objects/")) live += amount;
  }, null, ok, null, false));
  return { detached: Math.round(detached / 1024), live: Math.round(live / 1024) };
}
async function openClose(url, ms = 350) {
  const t = gBrowser.addTrustedTab(url, { inBackground: false });
  await wait(ms);
  gBrowser.removeTab(t, { animate: false });
}
async function win(opts) {
  const w = OpenBrowserWindow(opts);
  await new Promise(r => w.addEventListener("load", r, { once: true }));
  await wait(2500);
  w.close();
  await wait(400);
}
const PAGE = "chrome://rigel/content/";
const S = {
  windows: [3, () => win()],
  windowsPrivate: [3, () => win({ private: true })],
  tabs: [40, () => openClose("data:text/html,<title>x</title>x", 60)],
  layouts: [5, async () => { for (const l of ["dock", "komuta", "yanpanel", "klasik", "ada"]) { await Rigel.layout.set(l); await wait(80); } }],
  settings: [8, async () => { for (const h of ["", "#studyo", "#bellek", "#modlar"]) await openClose(PAGE + "settings/settings.html" + h); }],
  pages: [8, async () => { for (const p of ["newtab/newtab.html", "library/library.html", "store/store.html"]) await openClose(PAGE + p); }],
  palette: [40, async () => { Rigel.palette.open({ query: "dü" }); await wait(60); Rigel.palette.close(); await wait(40); }],
  modes: [6, async () => { for (const m of ["odak", "arastirma", "izleme", "gunluk"]) { Rigel.modes.apply(m); await wait(250); } }],
  modePicker: [40, async () => { Rigel.modes.open(); await wait(60); Rigel.modes.close(); await wait(40); }],
  notes: [30, async () => { Rigel.notes.open(); await wait(60); Rigel.notes.close(); await wait(50); }],
  guide: [30, async () => { Rigel.guide.open(); await wait(60); Rigel.guide.close(); await wait(50); }],
  switcher: [25, async () => {
    const key = (t, k, ctrlKey) => window.dispatchEvent(new KeyboardEvent(t, { key: k, ctrlKey, bubbles: true, cancelable: true }));
    if (gBrowser.tabs.length < 3) for (let i = 0; i < 2; i++) gBrowser.addTrustedTab("data:text/html,x");
    key("keydown", "Tab", true); await wait(260); key("keyup", "Control", false); await wait(60);
  }],
  split: [20, async () => { const a = gBrowser.addTrustedTab("data:text/html,a"); const b = gBrowser.addTrustedTab("data:text/html,b"); gBrowser.selectedTab = a; Rigel.split.with(b); await wait(80); Rigel.split.setRatio(67); await wait(40); gBrowser.removeTab(b, { animate: false }); gBrowser.removeTab(a, { animate: false }); await wait(60); }],
  drawers: [25, async () => { for (const x of ["tabs", "downloads"]) { Rigel.drawers.toggle(x); await wait(60); Rigel.drawers.toggle(x); await wait(60); } }],
  webpanels: [6, async () => {
    const id = Rigel.webpanels.add("https://localhost.localhost/", "t"); await wait(300);
    const p = Rigel.webpanels.list().at(-1); Rigel.webpanels.open(p.id); await wait(500); Rigel.webpanels.close(); Rigel.webpanels.remove(p.id); await wait(100);
  }],
  mods: [6, async () => { for (const m of ["compact-tabs", "rounded-off"]) { await Rigel.mods.setEnabled(m, true); await wait(150); await Rigel.mods.setEnabled(m, false); await wait(150); } }],
};
async function idle() {
  for (let i = 0; i < 12; i++) gBrowser.addTrustedTab(`data:text/html,<title>sekme ${i}</title>x`);
  await wait(30000); // açılış işleri bitsin
  const cpu = async () => { const i = await ChromeUtils.requestProcInfo(); return { t: i.cpuTime, threads: i.threads.map(x => [x.name, x.cpuTime]) }; };
  const a = await cpu();
  await wait(20000);
  const b = await cpu();
  const old = new Map(a.threads);
  const top = b.threads.map(([n, t]) => [n, t - (old.get(n) ?? 0)]).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([n, t]) => `${n} %${(t / 2e8).toFixed(1)}`).join(", ");
  return { cpu: ((b.t - a.t) / 2e8).toFixed(1), detail: top };
}
if (MODE && !Services.env.get("RIGEL_LEAK_ON")) {
  Services.env.set("RIGEL_LEAK_ON", "1");
  setTimeout(async () => {
    let r;
    try {
      if (MODE === "idle") r = await idle();
      else {
        const [n, fn] = S[MODE];
        const turn = async () => { for (let i = 0; i < n; i++) await fn(); };
        await fn();
        const a = await usage(); await turn();
        const b = await usage(); await turn();
        const c = await usage();
        r = { detached: c.detached, grow1: b.live - a.live, grow2: c.live - b.live, dom: document.getElementsByTagName("*").length };
      }
    } catch (e) { r = { error: `${e} ${e.stack}` }; }
    dump(`[OLC] ${JSON.stringify(r)}\n`);
    Services.startup.quit(Ci.nsIAppStartup.eForceQuit);
  }, 5000);
}

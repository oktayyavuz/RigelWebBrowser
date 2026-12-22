// ==UserScript==
// @name           Rigel sekme geçişi ve kısayol kılavuzu
// @description    Ctrl+Tab: son kullanılan sekmelerin küçük resimli şeridi (rigel.switcher); Ctrl+/ ve F1: kısayol kılavuzu
// ==/UserScript==

const BASE = "chrome://userscripts/content/";

const ready = () => window.gBrowserInit?.delayedStartupFinished
  ? Promise.resolve()
  : new Promise(resolve => {
    const topic = "browser-delayed-startup-finished";
    const obs = subject => {
      if (subject !== window) return;
      Services.obs.removeObserver(obs, topic);
      resolve();
    };
    Services.obs.addObserver(obs, topic);
  });

const parts = ready()
  .then(() => Promise.allSettled(["switcher", "guide"].map(n => import(`${BASE}switcher/${n}.mjs`).then(m => m.init(window)))))
  .then(rs => rs.map(r => {
    if (r.status === "rejected") dump(`[rigel] sekme geçişi yüklenemedi: ${r.reason}\n${r.reason?.stack}\n`);
    return r.value;
  }));

window.addEventListener("unload", () => parts.then(ps => ps.forEach(p => p?.destroy?.())), { once: true });

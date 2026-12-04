// ==UserScript==
// @name           Rigel sinema modu
// @description    Video siteleri için sinema modu: arayüz gizlenir, video dışı kararır, hız kısayolları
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

const part = ready()
  .then(() => import(BASE + "cinema/cinema.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] sinema modu yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

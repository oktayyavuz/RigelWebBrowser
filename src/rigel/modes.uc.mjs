// ==UserScript==
// @name           Rigel çalışma kipleri
// @description    Düzen, paneller ve bildirimleri tek hamlede değiştiren kipler (Ctrl+Alt+M)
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
  .then(() => import(BASE + "modes/modes.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] çalışma kipleri yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

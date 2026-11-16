// ==UserScript==
// @name           Rigel web panelleri
// @description    Sağ kenarda site simgeleri şeridi ve yan panel (rigel.webpanels); WhatsApp, Gemini gibi siteler yanda açık kalır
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
  .then(() => import(BASE + "webpanels/panels.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] web panelleri yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

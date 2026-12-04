// ==UserScript==
// @name           Rigel odak oturumu
// @description    Belirli süre boyunca seçilen siteleri engeller; pencerede geri sayım hapı (rigel.focus.*)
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
  .then(() => import(BASE + "focus/focus.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] odak oturumu yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

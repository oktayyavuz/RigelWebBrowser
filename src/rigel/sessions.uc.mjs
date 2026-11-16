// ==UserScript==
// @name           Rigel oturumlar
// @description    Adlı oturumlar: sekme setini kaydet, tek tıkla aç (rigel-sessions.json)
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
  .then(() => import(BASE + "sessions/sessions.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] oturum modülü yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

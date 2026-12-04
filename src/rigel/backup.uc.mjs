// ==UserScript==
// @name           Rigel ayar yedeği
// @description    Ayarları, modları, görünümü ve bang'leri tek JSON dosyasına dışa/içe aktarır (Rigel.backup)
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
  .then(() => import(BASE + "backup/backup.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] ayar yedeği yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

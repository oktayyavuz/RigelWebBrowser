// ==UserScript==
// @name           Rigel bölünmüş görünüm
// @description    Yan yana sayfalar için oran, yer değiştirme ve kayıtlı ikililer (rigel.split.*)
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
  .then(() => import(BASE + "split/split.mjs"))
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] bölünmüş görünüm yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

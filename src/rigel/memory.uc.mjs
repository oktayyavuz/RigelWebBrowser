// ==UserScript==
// @name           Rigel bellek
// @description    Kullanılmayan sekmeleri uyutma (Ayarlar › Bellek, rigel.memory.autoUnloadMinutes)
// ==/UserScript==

const part = import("chrome://userscripts/content/memory/unload.mjs")
  .then(m => m.init(window))
  .catch(e => dump(`[rigel] bellek modülü yüklenemedi: ${e}\n${e.stack}\n`));

window.addEventListener("unload", () => part.then(p => p?.destroy?.()), { once: true });

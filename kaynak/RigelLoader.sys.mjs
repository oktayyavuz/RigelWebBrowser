/* Rigel arayüzünü programın kendi klasöründen (browser/rigel) yükler; profile bağlantı ya da config.js gerekmez. */
export const RigelLoader = {
  init() {
    const dir = Services.dirsvc.get("XCurProcD", Ci.nsIFile);
    for (const p of ["rigel", "utils", "chrome.kayit"]) dir.append(p);
    if (!dir.exists()) {
      console.error("Rigel arayüzü bulunamadı:", dir.path);
      return;
    }
    Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(dir);
    ChromeUtils.importESModule("chrome://userchromejs/content/boot.sys.mjs");
  },
};

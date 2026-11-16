// Rigel sürümü: kurulum klasöründeki VERSION dosyası ("0.1.1-<içerik özeti>"). Profilin chrome/JS bağlantısı
// kurulum klasörüne (ya da geliştirmede depodaki src/rigel'e) gittiği için bağlantı çözülüp yukarı doğru aranır.
import { NetUtil } from "resource://gre/modules/NetUtil.sys.mjs";

function readText(file) {
  const ch = NetUtil.newChannel({ uri: Services.io.newFileURI(file), loadUsingSystemPrincipal: true });
  const stream = ch.open();
  try {
    return NetUtil.readInputStreamToString(stream, stream.available(), { charset: "UTF-8" });
  } finally {
    stream.close();
  }
}

let cached = null;

/** { version: "0.1.1", stamp: "<özet>" } ya da bulunamazsa { version: "", stamp: "" } */
export function rigelVersion() {
  if (cached) return cached;
  cached = { version: "", stamp: "" };
  try {
    const reg = Cc["@mozilla.org/chrome/chrome-registry;1"].getService(Ci.nsIChromeRegistry);
    const uri = reg.convertChromeURL(Services.io.newURI("chrome://rigel-branding/content/version.mjs"));
    let dir = uri.QueryInterface(Ci.nsIFileURL).file;
    dir.normalize(); // sembolik bağlantıları çöz
    for (let i = 0; i < 4 && dir.parent; i++) {
      dir = dir.parent;
      const f = dir.clone();
      f.append("VERSION");
      if (!f.exists()) continue;
      const m = readText(f).trim().match(/^(\d+(?:\.\d+)+)(?:-([0-9a-f]+))?/);
      if (m) {
        cached = { version: m[1], stamp: m[2] ?? "" };
        break;
      }
    }
  } catch (e) {
    dump(`[rigel-brand] sürüm okunamadı: ${e}\n`);
  }
  return cached;
}

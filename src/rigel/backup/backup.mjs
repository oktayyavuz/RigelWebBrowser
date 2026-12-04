// Ayar yedeği: Rigel tercihlerini (görünüm, düzen, mod ayarları, bang'ler, alanlar, web panelleri,
// kısayollar, bellek/bildirim tercihleri ve seçili güvenli tarayıcı ayarları) tek JSON dosyasına dışa/içe aktarır.
//   Rigel.backup = { snapshot(), exportToFile(), importFromFile(), applySnapshot(snap) }

import { Disposer } from "../zen/util.mjs";
import { MODE_PREF, SAVER_PREF, setMode } from "../memory/saver.mjs";

export const FORMAT = "rigel-backup";
export const VERSION = 1;

// Geçici / makineye özgü durum tercihleri yedeğe alınmaz.
export const EXCLUDED_RIGEL_PREFS = new Set([
  "rigel.focus.endsAt",
  "rigel.look.undo",
  "rigel.look.state.auto",
  "rigel.mods.seeded",
  "rigel.welcome.done",
]);

// Rigel ayarları sayfasından yönetilen, güvenli tarayıcı tercihleri (keyfi Firefox tercihlerine izin verilmez).
export const SAFE_EXTRA_PREFS = [
  "browser.startup.page",
  "browser.tabs.insertAfterCurrent",
  "browser.tabs.closeWindowWithLastTab",
  "browser.tabs.warnOnClose",
  "browser.tabs.unloadOnLowMemory",
  "browser.ctrlTab.sortByRecentlyUsed",
  "browser.toolbars.bookmarks.visibility",
  "browser.contentblocking.category",
  "dom.security.https_only_mode",
  "dom.security.https_only_mode_pbm",
  "privacy.globalprivacycontrol.enabled",
  "privacy.globalprivacycontrol.functionality.enabled",
  "privacy.query_stripping.enabled",
  "privacy.query_stripping.enabled.pbmode",
  "media.peerconnection.ice.default_address_only",
  "network.cookie.cookieBehavior",
  "privacy.sanitize.sanitizeOnShutdown",
  "privacy.clearOnShutdown_v2.cookiesAndStorage",
  "privacy.clearOnShutdown_v2.historyFormDataAndDownloads",
  "privacy.clearOnShutdown_v2.cache",
  "dom.disable_open_during_load",
  "browser.download.useDownloadDir",
  "browser.translations.enable",
  "browser.translations.automaticallyPopup",
  "media.ffmpeg.vaapi.enabled",
  "media.videocontrols.picture-in-picture.enable-when-switching-tabs.enabled",
  "media.videocontrols.picture-in-picture.video-toggle.enabled",
];

const SAFE_EXTRA_SET = new Set(SAFE_EXTRA_PREFS);

export function isAllowedPref(name) {
  if (typeof name !== "string" || !name || name.length > 160) return false;
  if (name.startsWith("rigel.")) return !EXCLUDED_RIGEL_PREFS.has(name);
  return SAFE_EXTRA_SET.has(name);
}

function isValidPrefValue(v) {
  if (typeof v === "boolean" || typeof v === "string") return true;
  if (typeof v === "number" && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647) return true;
  return false;
}

export function buildSnapshot({ prefs = {}, rigelVersion = "" } = {}) {
  const clean = {};
  for (const k of Object.keys(prefs).sort()) {
    if (isAllowedPref(k) && isValidPrefValue(prefs[k])) clean[k] = prefs[k];
  }
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    rigelVersion: String(rigelVersion || ""),
    prefs: clean,
  };
}

/**
 * Yedek JSON metnini doğrular ve güvenli tercih nesnesini döndürür.
 * Geçersizse açıklayıcı Türkçe Error fırlatır.
 */
export function parseSnapshot(text) {
  let raw;
  try {
    raw = JSON.parse(String(text ?? ""));
  } catch {
    throw new Error("Geçersiz JSON dosyası");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Yedek biçimi tanınamadı");
  if (raw.format !== FORMAT) throw new Error("Bu dosya bir Rigel ayar yedeği değil");
  if (raw.version !== VERSION) throw new Error(`Desteklenmeyen yedek sürümü: ${raw.version}`);
  if (!raw.prefs || typeof raw.prefs !== "object" || Array.isArray(raw.prefs)) throw new Error("Yedekte ayar listesi yok");

  const prefs = {};
  let skipped = 0;
  for (const [k, v] of Object.entries(raw.prefs)) {
    if (!isAllowedPref(k) || !isValidPrefValue(v)) {
      skipped++;
      continue;
    }
    prefs[k] = v;
  }
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    rigelVersion: typeof raw.rigelVersion === "string" ? raw.rigelVersion : "",
    prefs,
    count: Object.keys(prefs).length,
    skipped,
  };
}

function readPref(P, name) {
  const type = P.getPrefType(name);
  if (type === P.PREF_BOOL) return P.getBoolPref(name);
  if (type === P.PREF_INT) return P.getIntPref(name);
  if (type === P.PREF_STRING) return P.getStringPref(name);
  return undefined;
}

function writePref(P, name, value) {
  if (typeof value === "boolean") P.setBoolPref(name, value);
  else if (typeof value === "number") P.setIntPref(name, value);
  else if (typeof value === "string") P.setStringPref(name, value);
}

export function collectSnapshot(rigelVersion = "") {
  const P = Services.prefs;
  const prefs = {};
  for (const name of P.getChildList("rigel.")) {
    if (!isAllowedPref(name) || !P.prefHasUserValue(name)) continue;
    const v = readPref(P, name);
    if (isValidPrefValue(v)) prefs[name] = v;
  }
  for (const name of SAFE_EXTRA_PREFS) {
    if (!P.prefHasUserValue(name)) continue;
    const v = readPref(P, name);
    if (isValidPrefValue(v)) prefs[name] = v;
  }
  return buildSnapshot({ prefs, rigelVersion });
}

export function applySnapshot(parsed) {
  const P = Services.prefs;
  let applied = 0;
  for (const [name, value] of Object.entries(parsed.prefs)) {
    if (!isAllowedPref(name) || !isValidPrefValue(value)) continue;
    if (name === MODE_PREF || name === SAVER_PREF) continue;
    try {
      writePref(P, name, value);
      applied++;
    } catch (e) {
      dump(`[rigel] yedek tercihi yazılamadı (${name}): ${e}\n`);
    }
  }
  if (MODE_PREF in parsed.prefs) {
    setMode(parsed.prefs[MODE_PREF]);
    applied++;
  } else if (SAVER_PREF in parsed.prefs) {
    setMode(parsed.prefs[SAVER_PREF] ? "aggressive" : "off");
    applied++;
  }
  return applied;
}

function pickFile(win, { mode, title, defaultName }) {
  return new Promise(resolve => {
    const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    fp.init(win.browsingContext, title, mode);
    fp.appendFilter("Rigel yedeği (*.json)", "*.json");
    fp.appendFilters(Ci.nsIFilePicker.filterAll);
    if (defaultName) fp.defaultString = defaultName;
    fp.defaultExtension = "json";
    fp.open(rv => resolve(rv === Ci.nsIFilePicker.returnOK || rv === Ci.nsIFilePicker.returnReplace ? fp.file : null));
  });
}

export function init(win) {
  const root = win.document.documentElement;
  if (root.hasAttribute("taskbartab")) return null;
  const Rigel = (win.Rigel ??= {});
  const d = new Disposer();
  const toast = (t, o) => Rigel.toast?.(t, o);

  async function currentVersion() {
    try {
      const m = await import("chrome://rigel-branding/content/version.mjs");
      return m.rigelVersion?.() ?? "";
    } catch {
      return "";
    }
  }

  async function exportToFile() {
    const day = new Date().toISOString().slice(0, 10);
    const file = await pickFile(win, {
      mode: Ci.nsIFilePicker.modeSave,
      title: "Rigel ayar yedeğini kaydet",
      defaultName: `rigel-yedek-${day}.json`,
    });
    if (!file) return false;
    try {
      const snap = collectSnapshot(await currentVersion());
      await IOUtils.writeUTF8(file.path, JSON.stringify(snap, null, 2) + "\n");
      toast(`Ayar yedeği kaydedildi (${Object.keys(snap.prefs).length} ayar)`);
      return true;
    } catch (e) {
      toast("Yedek kaydedilemedi: " + (e?.message ?? e), { error: true });
      return false;
    }
  }

  async function importFromFile() {
    const file = await pickFile(win, {
      mode: Ci.nsIFilePicker.modeOpen,
      title: "Rigel ayar yedeği seç",
    });
    if (!file) return false;
    let parsed;
    try {
      const text = await IOUtils.readUTF8(file.path);
      parsed = parseSnapshot(text);
    } catch (e) {
      toast("Yedek okunamadı: " + (e?.message ?? e), { error: true });
      return false;
    }
    if (!parsed.count) {
      toast("Yedekte uygulanacak ayar yok", { error: true });
      return false;
    }
    const ok = await Rigel.dialog?.confirm({
      title: "Ayar yedeğini içe aktar?",
      message: `${parsed.count} ayar mevcut tercihlerin üstüne yazılacak.${parsed.skipped ? ` (${parsed.skipped} geçersiz/kapsam dışı girdi atlandı.)` : ""} Çoğu ayar anında uygulanır.`,
      okLabel: "İçe aktar",
      cancelLabel: "Vazgeç",
    });
    if (!ok) return false;
    const n = applySnapshot(parsed);
    toast(`${n} ayar içe aktarıldı`);
    return true;
  }

  const api = {
    snapshot: async () => collectSnapshot(await currentVersion()),
    exportToFile,
    importFromFile,
    applySnapshot,
    parseSnapshot,
  };
  Rigel.backup = api;
  d.add(() => {
    if (Rigel.backup === api) delete Rigel.backup;
  });

  let registered = [];
  function registerCommands() {
    const reg = Rigel.commands;
    if (!reg) return false;
    const put = spec => {
      reg.register(spec);
      registered.push(spec.id);
    };
    put({
      id: "backup.export", label: "Ayar yedeğini dışa aktar…", icon: "download",
      sub: "görünüm, düzen, mod ayarları ve kısayollar (JSON)", keywords: "yedek backup dışa aktar export ayar kaydet",
      run: exportToFile,
    });
    put({
      id: "backup.import", label: "Ayar yedeğini içe aktar…", icon: "folder",
      sub: "JSON dosyasından Rigel ayarlarını geri yükle", keywords: "yedek backup içe aktar import geri yükle ayar",
      run: importFromFile,
    });
    return true;
  }
  if (!registerCommands()) {
    d.on(win, "rigel:components-ready", () => registerCommands(), { once: true });
    let tries = 0;
    const t = win.setInterval(() => {
      if (registerCommands() || ++tries > 40) win.clearInterval(t);
    }, 250);
    d.add(() => win.clearInterval(t));
  }
  d.add(() => {
    for (const id of registered) Rigel.commands?.unregister?.(id);
  });

  return { destroy: () => d.run() };
}

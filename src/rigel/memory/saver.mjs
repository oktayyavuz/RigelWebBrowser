// Kademeli "Bellek tasarrufu" profilleri:
// - off (Standart): varsayılan Firefox/Rigel önbellekleri ve tam site yalıtımı.
// - balanced (Dengeli): tam site yalıtımı korunur; hazır bekleyen boş süreçler kapanır, geri/ileri ve resim önbellekleri kısılır.
// - aggressive (Agresif): bilinmeyen siteler ortak süreçleri paylaşır (giriş yapılan/COOP/izinli siteler ayrı kalır) ve önbellekler en aza iner.
//
// Eski rigel.memory.saver (boolean) tercihi geriye dönük uyumluluk için eşzamanlı tutulur.

export const SAVER_PREF = "rigel.memory.saver";
export const MODE_PREF = "rigel.memory.mode";

export const BALANCED_PREFS = {
  // Hazır bekleyen boş süreç yok: sekme açılışı birkaç on ms yavaşlar, kalıcı ~50-60 MB kazanılır
  "dom.ipc.processPrelaunch.enabled": false,
  // Geri/ileri önbelleği: bellekte en çok 2 sayfa
  "browser.sessionhistory.max_total_viewers": 2,
  // Çözülmüş resim önbelleği 256 MB -> 128 MB
  "image.mem.surfacecache.max_size_kb": 131072,
  // Bellek içi disk önbelleği 64 MB
  "browser.cache.memory.capacity": 65536,
  // Sekme başına oturum geçmişi girdisi
  "browser.sessionhistory.max_entries": 30,
};

export const AGGRESSIVE_PREFS = {
  // Bilinmeyen siteler ortak web süreçlerini paylaşır; giriş yapılan, COOP kullanan ve izin verilen siteler Firefox'un
  // sezgisiyle yine kendi sürecinde yalıtılır (yeniden başlatınca).
  "fission.webContentIsolationStrategy": 2,
  // Ortak süreç sayısı üst sınırı (yeniden başlatınca)
  "dom.ipc.processCount": 4,
  "dom.ipc.processPrelaunch.enabled": false,
  "browser.sessionhistory.max_total_viewers": 1,
  // Çözülmüş resim önbelleği 256 MB -> 64 MB
  "image.mem.surfacecache.max_size_kb": 65536,
  // Bellek içi disk önbelleği 32 MB
  "browser.cache.memory.capacity": 32768,
  "browser.sessionhistory.max_entries": 20,
};

// Eski adla içe aktaranlar için
export const SAVER_PREFS = AGGRESSIVE_PREFS;

export const MANAGED_PREFS = [...new Set([...Object.keys(BALANCED_PREFS), ...Object.keys(AGGRESSIVE_PREFS)])];

export function normalizeMode(value, legacyBool = false) {
  if (value === "balanced" || value === "aggressive" || value === "off") return value;
  return legacyBool ? "aggressive" : "off";
}

export function prefsForMode(mode) {
  if (mode === "balanced") return BALANCED_PREFS;
  if (mode === "aggressive") return AGGRESSIVE_PREFS;
  return {};
}

export function modeOf() {
  const P = Services.prefs;
  const raw = P.prefHasUserValue(MODE_PREF) ? P.getStringPref(MODE_PREF, "off") : "";
  return normalizeMode(raw, P.getBoolPref(SAVER_PREF, false));
}

export function setMode(mode) {
  const next = normalizeMode(mode, false);
  const P = Services.prefs;
  const target = prefsForMode(next);
  for (const name of MANAGED_PREFS) {
    if (!(name in target)) {
      if (P.prefHasUserValue(name)) P.clearUserPref(name);
      continue;
    }
    const value = target[name];
    if (typeof value === "boolean") P.setBoolPref(name, value);
    else P.setIntPref(name, value);
  }
  P.setStringPref(MODE_PREF, next);
  P.setBoolPref(SAVER_PREF, next !== "off");
  return next;
}

export function setSaver(on) {
  return setMode(on ? "aggressive" : "off");
}

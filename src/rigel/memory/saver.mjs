// "Bellek tasarrufu" profili: Ayarlar'daki anahtar bu tercihleri kullanıcı değeri olarak yazar; kapatınca siler (varsayılana döner).
// Varsayılan Rigel tercihleri (prefs/rigel.js) güvenlik açısından ödünsüzdür; bu profil daha fazla RAM kazanmak için
// yalıtımı ve önbellekleri kısar.

export const SAVER_PREF = "rigel.memory.saver";

export const SAVER_PREFS = {
  // Bilinmeyen siteler ortak web süreçlerini paylaşır; giriş yapılan, COOP kullanan ve izin verilen siteler Firefox'un
  // sezgisiyle yine kendi sürecinde yalıtılır. Siteler arası yalıtımın bir kısmından vazgeçmek demektir (yeniden başlatınca).
  "fission.webContentIsolationStrategy": 2,
  // Ortak süreç sayısı üst sınırı (yeniden başlatınca)
  "dom.ipc.processCount": 4,
  // Hazır bekleyen boş süreç yok: sekme açılışı birkaç on ms yavaşlar, kalıcı ~50 MB kazanılır
  "dom.ipc.processPrelaunch.enabled": false,
  // Geri/ileri önbelleği: bellekteki sayfa sayısı
  "browser.sessionhistory.max_total_viewers": 1,
  // Çözülmüş resim önbelleği 256 MB -> 64 MB
  "image.mem.surfacecache.max_size_kb": 65536,
  // Bellek içi disk önbelleği
  "browser.cache.memory.capacity": 32768,
  // Sekme başına oturum geçmişi girdisi
  "browser.sessionhistory.max_entries": 20,
};

export function setSaver(on) {
  const P = Services.prefs;
  for (const [name, value] of Object.entries(SAVER_PREFS)) {
    if (!on) {
      P.clearUserPref(name);
    } else if (typeof value === "boolean") {
      P.setBoolPref(name, value);
    } else {
      P.setIntPref(name, value);
    }
  }
  P.setBoolPref(SAVER_PREF, !!on);
}

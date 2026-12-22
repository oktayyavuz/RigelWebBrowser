// Paletten doğrudan açılan ayar bölümleri. Kimlik ve başlıklar pages/settings/sections.mjs ile aynı olmalı
// (search/tests/settings-sections.test.mjs denetler); o dosya sayfa modüllerini yüklediği için buradan içe aktarılmaz.
export const SETTINGS_SECTIONS = [
  ["gorunum", "Görünüm", "düzen, tema, renk"],
  ["kipler", "Çalışma kipleri", "odak, düzen, program"],
  ["studyo", "Görünüm stüdyosu", "köşeler, yazı, arka plan"],
  ["yenisekme", "Yeni sekme", "sayfa düzeni, kısayollar"],
  ["modlar", "Modlar", "CSS modları"],
  ["kisayollar", "Kısayollar", "klavye tuşları"],
  ["arama", "Arama", "arama motoru, !kısayollar"],
  ["baslangic", "Başlangıç", "açılış sayfası"],
  ["sekmeler", "Sekmeler", "sekme davranışı, gruplar"],
  ["bellek", "Bellek", "sekme uyutma, tasarruf"],
  ["ceviri", "Çeviri", "hedef dil"],
  ["gizlilik", "Gizlilik", "izleme koruması, çerezler"],
  ["izinler", "Site izinleri", "kamera, konum, bildirim"],
  ["indirmeler", "İndirmeler", "indirme klasörü"],
  ["uygulamalar", "Web uygulamaları", "siteyi uygulama gibi aç"],
  ["sistem", "Sistem", "donanım hızlandırma"],
  ["aktar", "İçe aktar", "yer imi, geçmiş, parola"],
  ["hakkinda", "Hakkında", "sürüm, lisans"],
].map(([id, title, sub]) => ({ id, title, sub }));

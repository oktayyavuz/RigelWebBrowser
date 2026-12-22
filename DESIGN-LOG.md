# Tasarım günlüğü

Yeni bir yüzey yapmadan önce oku. Reddedilenler yeniden önerilmez.

## Kalıcı kurallar

- Renk, köşe, gölge ve süre `theme/tokens.css`, `theme/look.css`, `theme/motion.css` belirteçlerinden gelir; bileşende sabit renk yok.
- Tek vurgu rengi (`--accent`). Marka gradyanı yalnız logoda.
- Bildirim hapı sayfa alanının üstünde, ortada çıkar; sekmeleri ve adresi örtmez.
- Hareket bir şey anlatır: açılan, taşınan ya da yer değiştiren şey hareket eder. `prefers-reduced-motion` ve `data-rigel-reduce-motion` izlenir.

## Reddedilenler

Gradyanlı yazı, parıltı ve hale, ızgara arka plan, cam gezinme çubuğu, yatay kayan ışık, uydurma istatistik ve sahte pano, "premium" dili, yıldız işareti, damla ya da kuyruklu logo, cetvelle çizilmiş geometrik logo. Kuru, tek renkli, belge kılığında ekranlar da aynı şekilde.

## Aralık 2026: çalışma kipleri ve yeni yüzeyler

- **Ad:** "Kip". "Mod" CSS modları için kullanılıyor, iki anlam karışmasın.
- **Seçici:** solda kipler, sağda büyük pencere minyatürü. Kipten kipe geçerken minyatürün parçaları (şerit, yan sütun, panel, dock) yeni yerine kayar; kipin ne yapacağı okunmadan görülür. Aynı çizim şeritteki göstergede ve ayar kartlarında küçük haliyle durur.
- **Örnek alınanlar:** VS Code profilleri (adlı ayar kümesi, hızlı seçici, klasöre bağlama), macOS Odak (programla açılma), Vivaldi sekme döşeme (bölme oranları).
- **Davranış:** kip yalnız kendi alanlarını değiştirir; çıkınca önceki değerler birebir döner. Elle yapılan değişiklik kalıcı olmaz, istenirse "Değişiklikleri bu kipe kaydet" ile yazılır.
- **Temizlik:** Ada sekmesindeki, dock noktasındaki, odak hapındaki ve yeni sekme logosundaki haleler kaldırıldı; yükleme çizgisindeki kayan ışık yerine tek yönlü ilerleme çizgisi geldi.

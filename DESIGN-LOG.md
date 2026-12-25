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

## 25 Aralık 2026: yeni tarayıcı logosu

- Mevcut logo (yörünge halkası + dört köşeli yıldız) artık beğenilmiyor.
- **Reddedildi (beşi de):** tavşan başı, koşan tavşan, yürüyen R, sol ayak izi, dalgalı mavi dev.
- **Nedenleri (Oktay'ın seçtikleri):** "Çocuksu / çizgi film", "Düz ve basit", "Fikirler alakasız", "Renkler" (turuncu + lacivert + canlı mavi).
- **İstenen hava:** "Hacimli ve parlak renkli"; Firefox ya da Edge gibi katmanlı, renk geçişli, derinliği olan ikon.
- **Oktay:** "rigelden bir şey çıkarmaya çalışıyorsun sürekli". Yıldız, gezegen, Orion, ayak, yörünge ve ad kökeninden türetilen logo fikirleri önerilmez; biçim, renk ve hacim kendi başına güzel olmalı.
- **Oktay:** "3d olmasın". Işıklı, gölgeli, kabarık 3B render logolar (girdap, burgu, düğüm, dalga, yelpaze) önerilmez. Derinlik yalnız renk geçişi ve üst üste binen katmanlarla verilir.
- **Düz vektör denemeleri:** Oktay: "b iyi ama farklı şeyler de dene". Beğenilen B · Halka: üst üste binen üç kalın bant, mor + pembe + turuncu, ortası boş. Girdap, dalga ve düğüm seçilmedi (neden belirtilmedi).
- **Son denemeler:** Çerçeve, bağ, geçit, imleç ve pervane de denendi. **Seçilen: B · Halka.** Oktay: "B den devam ya b iyi".
- **Son karar:** B · Halka, tamamen turuncu; "Canlı turuncuyu uygula" (`#d63a00 → #ff6a13 → #ffa94d`). Kor ve amber tonları ile sıcak, mor-pembe, mavi-mor ve marka mavisi seçilmedi.
- **Uygulama:** Çizimin tek kaynağı `src/rigel/theme/logo.mjs`; ikon dosyaları `node scripts/logo.mjs` ile üretilir, elle düzenlenmez. 32 px ve altında göbeği daha açık sürüm kullanılır. Gizli pencerede aynı halka mor tema renkleriyle görünür.
- **Hareket:** Karşılamada üç bant birbirinin altından çıkarak halkayı kapatır. Logonun arkasındaki hale kaldırıldı.
- Arayüzün vurgu rengi mavi kaldı. Rigel Techs'in kendi logosu değişmedi.

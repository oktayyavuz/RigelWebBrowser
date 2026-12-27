#!/usr/bin/env bash
# Rigel'i Firefox kaynağından derler -> $RIGEL_KAYNAK/cikti-<kip>
#   kaynak/derle.sh hazir     motor hazır iner, arayüz ve marka derlenir (birkaç dakika)
#   kaynak/derle.sh tam       motor dahil (saatler sürer; 16 GB RAM ve 40 GB disk ister)
# RIGEL_GOOGLE_ANAHTAR=<dosya>  Güvenli Gezinti anahtarını derlemeye gömer
set -euo pipefail
K="$(dirname "$(readlink -f "$0")")"; . "$K/ortam.sh"
export RIGEL_KIP="${1:-hazir}" FF_COMMIT MOZCONFIG="$K/mozconfig"
case "$RIGEL_KIP" in
  # hazir kipinde PyPI paketleri gerekmez; tam kipinde araç indirme adımı onları kullanır
  hazir) export MOZ_ARTIFACT_TASK="$FF_GOREV" MACH_BUILD_PYTHON_NATIVE_PACKAGE_SOURCE=none ;;
  tam) ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
"$K/indir.sh"; "$K/uygula.sh"
cd "$RIGEL_KAYNAK/firefox"
nice -n 10 ./mach --no-interactive build
B="$RIGEL_KAYNAK/derleme-$RIGEL_KIP/dist"
if [[ $RIGEL_KIP == hazir ]]; then # hazır motorun başlatıcısı "firefox" adıyla gelir, paket "rigel" bekler
  cp -f "$B/bin/firefox" "$B/bin/rigel"; cp -f "$B/bin/firefox-bin" "$B/bin/rigel-bin"
fi
nice -n 10 ./mach --no-interactive package-multi-locale --locales en-US tr
C="$RIGEL_KAYNAK/cikti-$RIGEL_KIP"; rm -rf "$C"; cp -rL "$B/rigel" "$C"
# Arayüz pakete eksiksiz girdi mi?
diff -rq "$RIGEL_KAYNAK/firefox/browser/components/rigel/JS" "$C/browser/rigel/JS" | grep '^Only\|^Yalnızca' \
  && { echo "Paketteki arayüz dosyaları eksik ya da yanlış yerde." >&2; exit 1; }
[[ -f $C/browser/rigel/utils/chrome.kayit ]] || { echo "Arayüz yükleyicisi pakette yok." >&2; exit 1; }
if [[ -n ${RIGEL_GOOGLE_ANAHTAR:-} ]]; then
  grep -qaFf <(tr -d '[:space:]' < "$RIGEL_GOOGLE_ANAHTAR") "$C/omni.ja" || { echo "Güvenli Gezinti anahtarı pakete girmedi." >&2; exit 1; }
else
  echo "UYARI: Güvenli Gezinti anahtarı yok, zararlı site uyarıları çalışmaz." >&2
fi
echo "Hazır: $C/rigel"

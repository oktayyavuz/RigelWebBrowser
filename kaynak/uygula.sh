#!/usr/bin/env bash
# Rigel markasını ve arayüzünü Firefox kaynağına yerleştirir (tekrar çalıştırılabilir).
set -euo pipefail
K="$(dirname "$(readlink -f "$0")")"; . "$K/ortam.sh"; FF="$RIGEL_KAYNAK/firefox"; R="$K/.."
cd "$FF"
git checkout -q -- browser/components/moz.build browser/components/BrowserComponents.manifest browser/installer/package-manifest.in browser/moz.configure browser/base/content/aboutDialog.js toolkit/modules/Troubleshoot.sys.mjs
V="$(tr -d '[:space:]' < "$R/VERSION")"; G="$(cut -d. -f1 browser/config/version.txt)"
# --- marka ---
B=browser/branding/rigel; rm -rf $B; cp -r browser/branding/unofficial $B
for s in 16 22 24 32 48 64 128 256; do rsvg-convert -w $s -h $s "$R/design/logo.svg" -o $B/default$s.png; done
for s in 16 32 48 64 128; do cp "$R/src/rigel/branding/content/icon$s.png" $B/default$s.png; done
for f in "$R"/src/rigel/branding/content/*; do n="$(basename "$f")"; [[ -f $B/content/$n ]] && cp "$f" "$B/content/$n"; done
for f in firefox firefox64; do cp "$R/packaging/windows/rigel.ico" $B/$f.ico; done
printf 'MOZ_APP_DISPLAYNAME=Rigel\nMOZ_MACBUNDLE_ID=rigel\n' > $B/configure.sh
sed -i -E 's/^(-brand-[a-z-]+|-vendor-short-name) = .*/\1 = Rigel/; s/^trademarkInfo = .*/trademarkInfo = Rigel is built on Mozilla Firefox. Firefox and the Firefox logos are trademarks of the Mozilla Foundation./' $B/locales/en-US/brand.ftl
sed -i -E 's/^(brand[A-Za-z]*Name)=.*/\1=Rigel/' $B/locales/en-US/brand.properties
sed -i -E 's#"https://nightly.mozilla.org"#"about:blank"#' $B/pref/firefox-branding.js
# --- arayüz ---
C=browser/components/rigel; rm -rf $C; mkdir -p $C/JS $C/CSS $C/resources
cp -r "$R/src/rigel/." $C/JS/; cp -r "$R/vendor/fx-autoconfig/profile/chrome/utils" $C/utils
cp "$K/RigelLoader.sys.mjs" $C/; cp "$R/prefs/rigel.js" $C/00-rigel.js; cp "$R/distribution/policies.json" $C/policies.json
# Varsayılan dil Türkçe. "00-" öneki: ayar dosyaları ters ada göre okunur, bizimki firefox.js'ten sonra gelsin.
printf '\npref("intl.locale.requested", "tr");\n' >> $C/00-rigel.js
# Google indirilen dosya listelerini yalnız Mozilla'nın anahtarına verir. İstekte kalırlarsa yanıt 404 olur ve
# zararlı site listeleri de inmez.
cat >> $C/00-rigel.js <<'P'
pref("urlclassifier.downloadBlockTable", "");
pref("urlclassifier.downloadAllowTable", "");
pref("browser.safebrowsing.downloads.remote.enabled", false);
P
# Paketleyici *.manifest dosyalarını ayıklar; çalışma anında kaydettiklerimiz .kayit uzantısıyla taşınır.
mv $C/utils/chrome.manifest $C/utils/chrome.kayit; mv $C/JS/branding/chrome.manifest $C/JS/branding/chrome.kayit
sed -i 's/chrome\.manifest/chrome.kayit/g' $C/JS/branding.sys.mjs
printf 'Rigel\n' | tee $C/CSS/OKU.txt > $C/resources/OKU.txt
# Dosyalar tek tek yazılır: "**" kalıbı hazir ve tam kiplerinde farklı klasörlere açılıyor.
python3 -I - "$C" <<'P'
import os, sys
c = sys.argv[1]
out = ['EXTRA_JS_MODULES += ["RigelLoader.sys.mjs"]', 'JS_PREFERENCE_FILES += ["00-rigel.js"]',
       'FINAL_TARGET_FILES[".."].distribution += ["policies.json"]']
for ust in ("CSS", "JS", "resources", "utils"):
    for d, alt, dosyalar in os.walk(os.path.join(c, ust)):
        alt.sort()
        yol = os.path.relpath(d, c)
        if dosyalar:
            hedef = "".join(f'["{p}"]' for p in yol.split(os.sep))
            liste = "".join(f'    "{yol}/{f}",\n' for f in sorted(dosyalar, key=str.lower))
            out.append(f"FINAL_TARGET_FILES.rigel{hedef} += [\n{liste}]")
open(os.path.join(c, "moz.build"), "w").write("\n".join(out) + "\n")
P
sed -i '0,/^DIRS += \[/s//DIRS += [\n    "rigel",/' browser/components/moz.build
printf '\n# Rigel arayüzü\ncategory browser-before-ui-startup resource:///modules/RigelLoader.sys.mjs RigelLoader.init\n' >> browser/components/BrowserComponents.manifest
printf '\n; Rigel\n@RESPATH@/browser/rigel/*\n@RESPATH@/browser/@PREF_DIR@/00-rigel.js\n@RESPATH@/distribution/policies.json\n' >> browser/installer/package-manifest.in
# Sitelere "Firefox" olarak tanıtılır; "Rigel/161" bilinmeyen tarayıcı sayılır ve bazı siteler bozulur.
sed -i 's/imply_option("MOZ_APP_VENDOR", "Mozilla")/imply_option("MOZ_APP_VENDOR", "Rigel")\nimply_option("MOZ_APP_UA_NAME", "Firefox")/' browser/moz.configure
# --- sürüm yazısı ---
sed -i -E "s/^( *version: )AppConstants\.MOZ_APP_VERSION_DISPLAY,/\1\"$V · Gecko $G\",/" browser/base/content/aboutDialog.js
sed -i -E "s/^( *)name: Services\.appinfo\.name,/\1name: \"Rigel\",/; s/^( *version: )AppConstants\.MOZ_APP_VERSION_DISPLAY,/\1\"$V (Gecko \" + AppConstants.MOZ_APP_VERSION_DISPLAY + \")\",/" toolkit/modules/Troubleshoot.sys.mjs
git diff --stat; git status --short | grep '^??' || true

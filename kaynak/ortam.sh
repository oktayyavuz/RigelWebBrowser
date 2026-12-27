# Ortak yollar. Kaynak kod, araçlar ve çıktı depo dışında durur (yolda boşluk ya da Türkçe harf olmasın).
export RIGEL_KAYNAK="${RIGEL_KAYNAK:-$HOME/rigel-kaynak}"
export MOZBUILD_STATE_PATH="$RIGEL_KAYNAK/mozbuild" L10NBASEDIR="$RIGEL_KAYNAK/l10n"
export DISABLE_TELEMETRY=1 MACH_NO_WRITE_TIMES=1 MACH_BUILD_PYTHON_NATIVE_PACKAGE_SOURCE=none
# FIREFOX_VERSION değişince güncellenir: etiketin commit'i ve Mozilla'nın linux64 derleme görevi (yalnız "hazir" kipi)
FF_COMMIT=33d569888c777e03a147c8318550602589eca55d
FF_GOREV=XZ4OKeMaShGchVgXAs1GnA

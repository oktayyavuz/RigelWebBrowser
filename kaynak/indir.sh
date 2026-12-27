#!/usr/bin/env bash
# Firefox kaynağını ve Türkçe çevirileri $RIGEL_KAYNAK altına indirir (varsa dokunmaz).
set -euo pipefail
K="$(dirname "$(readlink -f "$0")")"; . "$K/ortam.sh"
mkdir -p "$MOZBUILD_STATE_PATH"; cd "$RIGEL_KAYNAK"
al() { # al <klasör> <adres> <commit> [yalnız şu alt klasör]
  [[ -d $1/.git ]] && return 0
  git init -q "$1"; git -C "$1" remote add origin "$2"
  if [[ -n ${4:-} ]]; then
    git -C "$1" sparse-checkout set "$4"
    git -C "$1" fetch -q --depth 1 --filter=blob:none origin "$3"
  else
    git -C "$1" fetch -q --depth 1 origin "$3"
  fi
  git -C "$1" -c advice.detachedHead=false checkout -q FETCH_HEAD
}
al firefox https://github.com/mozilla-firefox/firefox.git "$FF_COMMIT"
[[ "$(tr -d '[:space:]' < firefox/browser/config/version.txt)" == "$(tr -d '[:space:]' < "$K/../FIREFOX_VERSION")" ]] \
  || { echo "ortam.sh içindeki FF_COMMIT, FIREFOX_VERSION ile uyuşmuyor." >&2; exit 1; }
CEVIRI="$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["tr"]["revision"])' firefox/browser/locales/l10n-changesets.json)"
al l10n https://github.com/mozilla-l10n/firefox-l10n.git "$CEVIRI" tr

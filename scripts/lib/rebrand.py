#!/usr/bin/env python3
"""Açılmış bir Firefox uygulama dizinini Rigel markasına çevirir (yerinde, tekrar çalıştırılabilir).

    python3 -I rebrand.py <uygulama dizini> [--kaynak <Rigel kök dizini>]

Uygulama dizini: içinde omni.ja ve browser/omni.ja bulunan klasör (Linux: firefox/, Windows: core/).
Yapılanlar (omni.ja dosyalarında):
  * localization/*/branding/brand.ftl, toolkit/branding/brandings.ftl  -> Rigel adı
  * chrome/*/locale/branding/brand.properties                          -> Rigel adı
  * chrome/browser/content/branding/*                                  -> Rigel simgeleri, logoları, yazı logosu
  * defaults/preferences/firefox-branding.js                           -> Mozilla güncelleme/sürüm notu adresleri about:blank olur
  * aboutDialog.js (Rigel hakkında penceresi), Troubleshoot.sys.mjs (about:support) -> uygulama adı Rigel, sürüm "<Rigel sürümü> · Gecko <N>"
omni.ja "optimized jar" biçimindedir (Python zipfile açamaz); standart zip (sıkıştırmasız) olarak yeniden yazılır.
Yalnızca standart kütüphane kullanılır.
"""
import io
import os
import re
import struct
import sys
import zipfile
import zlib

BRAND = "Rigel"
TRADEMARK = {
    "tr": "Rigel, Mozilla Firefox üzerine kuruludur. Firefox adı ve logoları Mozilla Vakfının tescilli markalarıdır.",
    "en-US": "Rigel is built on Mozilla Firefox. Firefox and the Firefox logos are trademarks of the Mozilla Foundation.",
}
# brandings.ftl: yalnız tarayıcının kendi özelliklerini adlandıran terimler (Monitor, Relay, VPN... Mozilla hizmetidir, kalır)
FEATURE_TERMS = {
    "-firefox-suggest-brand-name",
    "-firefox-home-brand-name",
    "-firefoxview-brand-name",
    "-firefoxlabs-brand-name",
    "-screenshots-brand-name",
    "-profiler-brand-name",
    "-translations-brand-name",
}


def log(msg):
    print(f"rebrand: {msg}", file=sys.stderr)


# ---------- omni.ja okuma / yazma ----------
class Entry:
    __slots__ = ("name", "data", "date_time", "attr", "system")

    def __init__(self, name, data, date_time, attr, system):
        self.name, self.data, self.date_time, self.attr, self.system = name, data, date_time, attr, system


def _inflate(method, raw):
    if method == 0:
        return raw
    if method == 8:
        return zlib.decompress(raw, -15)
    raise ValueError(f"desteklenmeyen sıkıştırma: {method}")


def read_entries(path):
    """Standart zip ya da Mozilla'nın "optimized jar" biçimini okur. Döndürür: (Entry listesi, standart_mı)."""
    with open(path, "rb") as fh:
        d = fh.read()
    if d[:4] == b"PK\x03\x04":
        try:
            with zipfile.ZipFile(io.BytesIO(d)) as z:
                return [Entry(i.filename, z.read(i), i.date_time, i.external_attr, i.create_system) for i in z.infolist()], True
        except zipfile.BadZipFile:
            pass
    e = d.rfind(b"PK\x05\x06")
    if e < 0:
        raise ValueError(f"{path}: zip değil")
    count, _cdsize, cdoff = struct.unpack("<HII", d[e + 10:e + 20])
    out, p = [], cdoff
    for _ in range(count):
        (sig, vmade, _vn, _fl, meth, tm, dt, _crc, csz, _usz, nl, xl, cl, _dk, _ia, ea, lho) = struct.unpack("<IHHHHHHIIIHHHHHII", d[p:p + 46])
        if sig != 0x02014B50:
            raise ValueError(f"{path}: bozuk merkezi dizin")
        name = d[p + 46:p + 46 + nl].decode("utf-8")
        p += 46 + nl + xl + cl
        _s, _v, _f, _m, _t, _dd, _c, _cs, _us, lnl, lxl = struct.unpack("<IHHHHHIIIHH", d[lho:lho + 30])
        start = lho + 30 + lnl + lxl
        date_time = (((dt >> 9) & 0x7F) + 1980, max((dt >> 5) & 0xF, 1), max(dt & 0x1F, 1), (tm >> 11) & 0x1F, (tm >> 5) & 0x3F, (tm & 0x1F) * 2)
        out.append(Entry(name, _inflate(meth, d[start:start + csz]), date_time, ea, vmade >> 8))
    return out, False


def write_zip(path, entries):
    tmp = path + ".rigel-tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED, allowZip64=True) as z:
        for e in entries:
            zi = zipfile.ZipInfo(e.name, e.date_time)
            zi.compress_type = zipfile.ZIP_STORED
            zi.create_system = e.system or 3
            zi.external_attr = e.attr
            z.writestr(zi, e.data, compress_type=zipfile.ZIP_STORED)
    os.replace(tmp, path)


# ---------- dönüşümler ----------
def patch_ftl(text, replace):
    """Fluent satırlarını yamalar; replace(id, değer) yeni değer ya da None (dokunma). Değişen iletinin girintili devam satırları atılır."""
    out, skipping = [], False
    for line in text.split("\n"):
        if skipping and re.match(r"^\s+\S", line):
            continue
        skipping = False
        m = re.match(r"^(-?[A-Za-z][\w-]*)\s*=\s*(.*)$", line)
        value = replace(m.group(1), m.group(2)) if m else None
        if value is None:
            out.append(line)
            continue
        out.append(f"{m.group(1)} = {value}")
        skipping = True
    return "\n".join(out)


def brand_ftl(locale):
    def rep(i, v):
        if re.fullmatch(r"-brand-[\w-]+", i) or i == "-vendor-short-name":
            return BRAND
        if i == "trademarkInfo":
            return TRADEMARK.get(locale, TRADEMARK["en-US"])
        return None
    return rep


def feature_ftl(i, v):
    return v.replace("Firefox", BRAND) if i in FEATURE_TERMS and "Firefox" in v else None


def brand_properties(text):
    out = []
    for line in text.split("\n"):
        m = re.match(r"^(brand\w*Name|vendorShortName)\s*=", line)
        out.append(f"{m.group(1)}={BRAND}" if m else line)
    return "\n".join(out)


URL_PREF = re.compile(r'^(\s*pref\("(?:app\.update\.url\.(?:manual|details)|app\.releaseNotesURL(?:\.[A-Za-z]+)?)",\s*)"[^"]*"(\);.*)$')


def branding_js(text):
    return "\n".join(URL_PREF.sub(r'\1"about:blank"\2', l) for l in text.split("\n"))


ABOUT_VERSION = re.compile(r'(let versionAttributes = \{\s*version: )(?:AppConstants\.MOZ_APP_VERSION_DISPLAY|"[^"]*")(,)')
SUPPORT_NAME = re.compile(r'(\n\s*name: )(?:Services\.appinfo\.name|"[^"]*")(,\n\s*osVersion:)')
SUPPORT_VERSION = re.compile(r'(\n\s*version: )(?:AppConstants\.MOZ_APP_VERSION_DISPLAY|"[^"]*" \+ AppConstants\.MOZ_APP_VERSION_DISPLAY \+ "\)")(,\n\s*buildID:)')


def read_versions(app, root):
    """(Rigel sürümü, Gecko ana sürümü). Bulunamazsa ("", "")."""
    rigel = gecko = ""
    try:
        with open(os.path.join(root, "VERSION"), encoding="utf-8") as fh:
            m = re.match(r"\s*(\d+(?:\.\d+)+)", fh.read())
            rigel = m.group(1) if m else ""
    except OSError:
        pass
    try:
        with open(os.path.join(app, "application.ini"), encoding="utf-8") as fh:
            m = re.search(r"^Version=(\d+)", fh.read(), re.M)
            gecko = m.group(1) if m else ""
    except OSError:
        pass
    return rigel, gecko


def about_dialog_js(text, rigel, gecko):
    if not rigel:
        return text
    shown = f"{rigel} \u00b7 Gecko {gecko}" if gecko else rigel
    return ABOUT_VERSION.sub(lambda m: f'{m.group(1)}"{shown}"{m.group(2)}', text)


def troubleshoot_js(text, rigel):
    text = SUPPORT_NAME.sub(lambda m: f'{m.group(1)}"{BRAND}"{m.group(2)}', text)
    if rigel:
        text = SUPPORT_VERSION.sub(lambda m: f'{m.group(1)}"{rigel} (Gecko " + AppConstants.MOZ_APP_VERSION_DISPLAY + ")"{m.group(2)}', text)
    return text


def build_rules(assets, rigel="", gecko=""):
    """(ad deseni, dönüştürücü) listesi. Dönüştürücü: (eşleşme, bayt) -> bayt."""
    def textual(fn):
        return lambda m, b: fn(m, b.decode("utf-8")).encode("utf-8")

    rules = [
        (re.compile(r"^localization/([^/]+)/branding/brand\.ftl$"), textual(lambda m, t: patch_ftl(t, brand_ftl(m.group(1))))),
        (re.compile(r"^localization/[^/]+/toolkit/branding/brandings\.ftl$"), textual(lambda m, t: patch_ftl(t, feature_ftl))),
        (re.compile(r"^chrome/[^/]+/locale/branding/brand\.properties$"), textual(lambda m, t: brand_properties(t))),
        (re.compile(r"^defaults/preferences/firefox-branding\.js$"), textual(lambda m, t: branding_js(t))),
        (re.compile(r"^chrome/browser/content/browser/aboutDialog\.js$"), textual(lambda m, t: about_dialog_js(t, rigel, gecko))),
        (re.compile(r"^modules/Troubleshoot\.sys\.mjs$"), textual(lambda m, t: troubleshoot_js(t, rigel))),
    ]
    if assets and os.path.isdir(assets):
        files = {f: os.path.join(assets, f) for f in os.listdir(assets) if os.path.isfile(os.path.join(assets, f))}

        def asset(m, b):
            p = files.get(m.group(1))
            if not p:
                return b
            with open(p, "rb") as fh:
                return fh.read()
        rules.append((re.compile(r"^chrome/browser/content/branding/([^/]+)$"), asset))
    return rules


def rebrand_omni(path, rules):
    if not os.path.isfile(path):
        return False
    entries, standard = read_entries(path)
    changed = 0
    for e in entries:
        for pat, fn in rules:
            m = pat.match(e.name)
            if m:
                new = fn(m, e.data)
                if new != e.data:
                    e.data, changed = new, changed + 1
                break
    if changed or not standard:
        write_zip(path, entries)
        log(f"{path}: {changed} dosya değişti" + ("" if standard else ", standart zip'e çevrildi"))
        return True
    log(f"{path}: zaten Rigel")
    return False


def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    root = None
    if "--kaynak" in argv:
        root = argv[argv.index("--kaynak") + 1]
        args = [a for a in args if a != root]
    if len(args) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    app = args[0]
    if root is None:
        root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    rigel, gecko = read_versions(app, root)
    rules = build_rules(os.path.join(root, "src", "rigel", "branding", "content"), rigel, gecko)
    found = False
    for rel in ("omni.ja", os.path.join("browser", "omni.ja")):
        p = os.path.join(app, rel)
        if os.path.isfile(p):
            found = True
            rebrand_omni(p, rules)
    if not found:
        log(f"{app}: omni.ja bulunamadı")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

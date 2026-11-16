// Kullanılmayan sekmeleri uyutma (bellek tasarrufu). Firefox'un gBrowser.discardBrowser'ı sekmeyi boşaltır:
// başlık, simge ve geçmiş kalır; sekmeye tıklayınca sayfa yeniden yüklenir.
//
// Pencere başına tek zamanlayıcı (dakikada bir) çalışır; sekme başına zamanlayıcı yoktur. Süre 0 ise zamanlayıcı kurulmaz.
// Uyutulmayanlar: seçili ve bölünmüş görünümde görünen sekme, sabitlenmiş, ses çalan / sesi kapatılmış,
// resim içinde resim, kamera-mikrofon-ekran paylaşan, yükleniyor, kaydedilmemiş form verisi olan,
// "asla uyutma" listesindeki siteler ve web uygulaması (görev çubuğu sekmesi) pencereleri.

export const MINUTES_PREF = "rigel.memory.autoUnloadMinutes";
export const NEVER_PREF = "rigel.memory.neverSites";
export const DEFAULT_MINUTES = 30;

const SWEEP_MS = 60 * 1000;
// Korunduğu için atlanan sekme bu süre boyunca yeniden denetlenmez (form verisi denetimi oturum durumunu serileştirir).
const RECHECK_MS = 5 * 60 * 1000;

const P = Services.prefs;

// ---------------------------------------------------------------- "asla uyutma" listesi
const normHost = h => String(h ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");

export function neverSites() {
  try {
    const v = JSON.parse(P.getStringPref(NEVER_PREF, "[]"));
    return Array.isArray(v) ? v.map(normHost).filter(Boolean) : [];
  } catch {
    return [];
  }
}
export function setNeverSites(list) {
  const uniq = [...new Set(list.map(normHost).filter(Boolean))].sort();
  P.setStringPref(NEVER_PREF, JSON.stringify(uniq));
  return uniq;
}
export function hostOf(uri) {
  try {
    return /^https?$/.test(uri.scheme) ? normHost(uri.host) : "";
  } catch {
    return "";
  }
}
/** Alan adı listede mi (alt alan adları da kapsanır: "ornek.com" -> "mail.ornek.com"). */
export function isNever(host, list = neverSites()) {
  const h = normHost(host);
  return !!h && list.some(s => h === s || h.endsWith("." + s));
}
export function toggleNever(host) {
  const h = normHost(host);
  if (!h) return null;
  const list = neverSites();
  const has = list.includes(h);
  setNeverSites(has ? list.filter(s => s !== h) : [...list, h]);
  return !has;
}

// ---------------------------------------------------------------- uygunluk
function hasUnsavedForm(win, tab) {
  try {
    const st = JSON.parse(win.SessionStore.getTabState(tab));
    const cur = st.entries?.[(st.index ?? st.entries.length) - 1];
    const fd = cur?.formdata ?? st.formdata;
    return !!fd && (Object.keys(fd.id ?? {}).length > 0 || Object.keys(fd.xpath ?? {}).length > 0);
  } catch {
    return false;
  }
}

/** Sekme uyutulmamalıysa nedenini döndürür, uyutulabilirse null. `manual`: kullanıcı açıkça istedi (sabitlenmiş sekmeler de uyur). */
export function protectedReason(win, tab, { manual = false } = {}) {
  const gBrowser = win.gBrowser;
  if (tab.closing || tab.selected || tab.hasAttribute("pending") || !tab.linkedPanel) return "gerekmiyor";
  const sel = gBrowser.selectedTab;
  if (tab.splitview && tab.splitview === sel?.splitview) return "bölünmüş görünüm";
  if (tab.pinned && !manual) return "sabit";
  if (tab.soundPlaying || tab.muted || tab.hasAttribute("soundplaying")) return "ses";
  if (tab.hasAttribute("pictureinpicture")) return "resim içinde resim";
  if (tab.hasAttribute("sharing") || tab._sharingState) return "paylaşım";
  if (tab.hasAttribute("busy")) return "yükleniyor";
  const browser = tab.linkedBrowser;
  const uri = browser?.currentURI;
  if (!uri || uri.spec === "about:blank") return "gerekmiyor";
  if (isNever(hostOf(uri))) return "asla uyutma listesi";
  const until = tab._rigelMemSkip ?? 0;
  if (until > Date.now()) return "yakın zamanda denetlendi";
  if (hasUnsavedForm(win, tab)) {
    tab._rigelMemSkip = Date.now() + RECHECK_MS;
    return "kaydedilmemiş form";
  }
  return null;
}

const isAppWindow = win => win.document.documentElement.hasAttribute("taskbartab");
const isBrowserWindow = win => !!win.gBrowser && !win.closed;

/** Bir penceredeki arka plan sekmelerini uyutur. `idleMs`: bu süreden uzun süredir kullanılmayanlar. Uyutulan sayısını döndürür. */
export function unloadBackground(win, { idleMs = 0, manual = false } = {}) {
  if (!isBrowserWindow(win) || isAppWindow(win)) return 0;
  const now = Date.now();
  let n = 0;
  for (const tab of win.gBrowser.tabs) {
    if (idleMs && now - (tab.lastAccessed ?? now) < idleMs) continue;
    if (protectedReason(win, tab, { manual })) continue;
    try {
      if (win.gBrowser.discardBrowser(tab)) n++;
    } catch {}
  }
  return n;
}

/** Tüm pencereleri boşaltır: arka plan sekmelerini uyutur, sonra her süreçte bellek küçültme ister. Uyutulan sayıyı döndürür. */
export function freeNow() {
  let n = 0;
  for (const win of Services.wm.getEnumerator("navigator:browser")) n += win.Rigel?.memory?.unloadBackground?.() ?? 0;
  // Uyutma bittikten sonra GC/CC ve yığın küçültme (tüm süreçlere gider).
  setTimeout(() => Services.obs.notifyObservers(null, "memory-pressure", "heap-minimize"), 500);
  return n;
}

// ---------------------------------------------------------------- pencere başına zamanlayıcı
export function init(win) {
  const Rigel = (win.Rigel ??= {});
  const app = isAppWindow(win);
  let timer = 0;

  const minutes = () => Math.max(0, P.getIntPref(MINUTES_PREF, DEFAULT_MINUTES));
  const sweep = () => {
    const m = minutes();
    if (m) unloadBackground(win, { idleMs: m * 60 * 1000 });
  };
  const arm = () => {
    win.clearInterval(timer);
    timer = 0;
    if (!app && minutes() > 0) timer = win.setInterval(sweep, SWEEP_MS);
  };
  const obs = { observe: arm };
  P.addObserver(MINUTES_PREF, obs);
  arm();

  Rigel.memory = {
    sweep,
    unloadBackground: (opts = {}) => unloadBackground(win, { manual: true, ...opts }),
    freeNow: () => freeNow(),
    protectedReason: tab => protectedReason(win, tab),
    isNever: host => isNever(host),
    neverSites,
    toggleNever,
    hostOf,
  };

  return {
    destroy() {
      win.clearInterval(timer);
      try { P.removeObserver(MINUTES_PREF, obs); } catch {}
    },
  };
}

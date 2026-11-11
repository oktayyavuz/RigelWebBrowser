// "Animasyonları azalt": rigel.reduceMotion = "auto" (sistemin prefers-reduced-motion tercihini izle, varsayılan) | "on" | "off".
// Etkinse kök öğeye data-rigel-reduce-motion yazılır; theme/reduce-motion.css tüm geçiş ve animasyonları kapatır.
// Hem tarayıcı pencerelerinde (reducemotion.uc.mjs) hem Rigel sayfalarında (theme/page.mjs) kullanılır.
// "on" iken web sayfaları da hareketi azaltsın diye ui.prefersReducedMotion = 1 yazılır; diğer kiplerde silinir.

const PREF = "rigel.reduceMotion";
const ATTR = "data-rigel-reduce-motion";
const SHEET = "chrome://userscripts/content/theme/reduce-motion.css";

export const modeOf = () => {
  const v = Services.prefs.getStringPref(PREF, "auto");
  return v === "on" || v === "off" ? v : "auto";
};

/** Pencerede şu an hareket azaltılıyor mu? */
export function effective(win) {
  const mode = modeOf();
  if (mode === "on") return true;
  if (mode === "off") return false;
  return !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function init(win) {
  const root = win.document.documentElement;
  let sheetLoaded = false;
  const ensureSheet = () => {
    if (sheetLoaded) return;
    sheetLoaded = true;
    if (win.windowUtils) win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);
    else {
      const link = win.document.createElement("link");
      link.rel = "stylesheet";
      link.href = SHEET;
      win.document.head.append(link);
    }
  };
  const mq = win.matchMedia("(prefers-reduced-motion: reduce)");
  const apply = () => {
    const on = effective(win);
    if (on) ensureSheet();
    root.toggleAttribute(ATTR, on);
    // Tek bir pencere yazsa yeter; değer aynıysa tercih değişmez.
    const want = modeOf() === "on";
    const has = Services.prefs.prefHasUserValue("ui.prefersReducedMotion");
    if (want && Services.prefs.getIntPref("ui.prefersReducedMotion", 0) !== 1) Services.prefs.setIntPref("ui.prefersReducedMotion", 1);
    else if (!want && has) Services.prefs.clearUserPref("ui.prefersReducedMotion");
  };
  const obs = { observe: apply };
  Services.prefs.addObserver(PREF, obs);
  mq.addEventListener("change", apply);
  apply();
  return () => {
    Services.prefs.removeObserver(PREF, obs);
    mq.removeEventListener("change", apply);
  };
}

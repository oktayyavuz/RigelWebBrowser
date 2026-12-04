// "Animasyonları azalt" (rigel.reduceMotion = auto|on|off) ve "Bulanıklık efektlerini kapat" (rigel.reduceBlur = bool).
// Etkinse kök öğeye data-rigel-reduce-motion / data-rigel-no-blur yazılır ve ilgili stil sayfaları yüklenir.
// Hem tarayıcı pencerelerinde (reducemotion.uc.mjs) hem Rigel sayfalarında (theme/page.mjs) kullanılır.
// "on" iken web sayfaları da hareketi azaltsın diye ui.prefersReducedMotion = 1 yazılır; diğer kiplerde silinir.

const PREF = "rigel.reduceMotion";
const BLUR_PREF = "rigel.reduceBlur";
const ATTR = "data-rigel-reduce-motion";
const BLUR_ATTR = "data-rigel-no-blur";
const SHEET = "chrome://userscripts/content/theme/reduce-motion.css";
const BLUR_SHEET = "chrome://userscripts/content/theme/reduce-blur.css";

export const modeOf = () => {
  const v = Services.prefs.getStringPref(PREF, "auto");
  return v === "on" || v === "off" ? v : "auto";
};

export const blurReduced = () => Services.prefs.getBoolPref(BLUR_PREF, false);

/** Pencerede şu an hareket azaltılıyor mu? */
export function effective(win) {
  const mode = modeOf();
  if (mode === "on") return true;
  if (mode === "off") return false;
  return !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function init(win) {
  const root = win.document.documentElement;
  let motionLoaded = false;
  let blurLoaded = false;

  const ensureSheet = (uri, userLevel) => {
    if (win.windowUtils) {
      win.windowUtils.loadSheetUsingURIString(uri, userLevel ? win.windowUtils.USER_SHEET : win.windowUtils.AUTHOR_SHEET);
    } else {
      const link = win.document.createElement("link");
      link.rel = "stylesheet";
      link.href = uri;
      win.document.head.append(link);
    }
  };

  const mq = win.matchMedia("(prefers-reduced-motion: reduce)");
  const apply = () => {
    const on = effective(win);
    if (on && !motionLoaded) {
      motionLoaded = true;
      ensureSheet(SHEET, false);
    }
    root.toggleAttribute(ATTR, on);

    const noBlur = blurReduced();
    if (noBlur && !blurLoaded) {
      blurLoaded = true;
      ensureSheet(BLUR_SHEET, true);
    }
    root.toggleAttribute(BLUR_ATTR, noBlur);

    // Tek bir pencere yazsa yeter; değer aynıysa tercih değişmez.
    const want = modeOf() === "on";
    const has = Services.prefs.prefHasUserValue("ui.prefersReducedMotion");
    if (want && Services.prefs.getIntPref("ui.prefersReducedMotion", 0) !== 1) Services.prefs.setIntPref("ui.prefersReducedMotion", 1);
    else if (!want && has) Services.prefs.clearUserPref("ui.prefersReducedMotion");
  };
  const obs = { observe: apply };
  Services.prefs.addObserver(PREF, obs);
  Services.prefs.addObserver(BLUR_PREF, obs);
  mq.addEventListener("change", apply);
  apply();
  return () => {
    Services.prefs.removeObserver(PREF, obs);
    Services.prefs.removeObserver(BLUR_PREF, obs);
    mq.removeEventListener("change", apply);
  };
}

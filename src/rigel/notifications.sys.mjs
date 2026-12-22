// ==UserScript==
// @name           Rigel bildirim gizliliği
// @description    Web bildirimlerinde içeriği gizler, sitenin sekmesi kapalıyken bildirimi bastırır. Uygulama başına bir kez yüklenir.
// ==/UserScript==

// Firefox web bildirimlerini (Notification, service worker showNotification, push) ana süreçte
// "@mozilla.org/alerts-service;1" üzerinden gösterir. Bu modül aynı sözleşme kimliğiyle bir JS fabrikası kaydeder;
// özgün hizmet sarmalanır, showAlert çağrılarında kökene göre süzülür ya da içerik sadeleştirilir.
// Ayarlar (tercihler):
//   rigel.notifications.hideContent   genel: içerik gizli (varsayılan kapalı)
//   rigel.notifications.onlyWithTab   genel: yalnız sitenin sekmesi açıkken göster (varsayılan kapalı)
//   rigel.notifications.quiet         sessiz: web bildirimleri gösterilmez (varsayılan kapalı)
//   rigel.notifications.sites         JSON { "<köken>": { hide: bool, tabOnly: bool } }; olmayan alan genel değeri izler

import { PrivateBrowsingUtils } from "resource://gre/modules/PrivateBrowsingUtils.sys.mjs";

const CONTRACT = "@mozilla.org/alerts-service;1";
const CLASS_ID = Components.ID("{4c1e6b0a-6f6d-4f1e-9a57-5b0a2f3d7c11}");
const PREF_HIDE = "rigel.notifications.hideContent";
const PREF_TAB = "rigel.notifications.onlyWithTab";
const PREF_SITES = "rigel.notifications.sites";
const PREF_QUIET = "rigel.notifications.quiet";

const log = msg => dump(`[rigel-notif] ${msg}\n`);

export function siteSettings() {
  try {
    const v = JSON.parse(Services.prefs.getStringPref(PREF_SITES, "{}"));
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** Köken için geçerli ayarlar: site değeri varsa o, yoksa genel. */
export function effective(origin) {
  const own = siteSettings()[origin] ?? {};
  return {
    hide: typeof own.hide === "boolean" ? own.hide : Services.prefs.getBoolPref(PREF_HIDE, false),
    tabOnly: typeof own.tabOnly === "boolean" ? own.tabOnly : Services.prefs.getBoolPref(PREF_TAB, false),
  };
}

function webOrigin(principal) {
  try {
    if (!principal || !/^https?$/.test(principal.scheme)) return "";
    return principal.originNoSuffix;
  } catch {
    return "";
  }
}

/** Gizli olmayan bir pencerede bu kökenin açık sekmesi var mı. */
function openTabFor(origin) {
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    if (win.closed || !win.gBrowser) continue;
    try {
      if (PrivateBrowsingUtils.isWindowPrivate(win)) continue;
      for (const tab of win.gBrowser.tabs) {
        const p = tab.linkedBrowser?.contentPrincipal;
        if (p && webOrigin(p) === origin) return tab;
      }
    } catch {}
  }
  return null;
}

/** "web.whatsapp.com" -> "Whatsapp" */
function siteName(origin) {
  try {
    const host = Services.io.newURI(origin).host;
    let suffix = "";
    try { suffix = Services.eTLD.getPublicSuffixFromHost(host); } catch {}
    const rest = suffix && host.endsWith("." + suffix) ? host.slice(0, -suffix.length - 1) : host;
    if (/^[\d.]+$|:/.test(host)) return host;
    const label = rest.split(".").pop() || host;
    return label.charAt(0).toLocaleUpperCase("tr") + label.slice(1);
  } catch {
    return origin;
  }
}

function cloneAlert(alert, title, text, imageURL) {
  const copy = Cc["@mozilla.org/alert-notification;1"].createInstance(Ci.nsIAlertNotification);
  copy.initWithObject({
    name: alert.name, imageURL, title, text, textClickable: alert.textClickable, cookie: alert.cookie,
    dir: alert.dir, lang: alert.lang, data: alert.data, principal: alert.principal,
    inPrivateBrowsing: alert.inPrivateBrowsing, requireInteraction: alert.requireInteraction,
    silent: alert.silent, vibrate: alert.vibrate, opaqueRelaunchData: alert.opaqueRelaunchData,
  });
  return copy;
}

// Aynı site çoğu zaman aynı olay için iki bildirim yollar (sayfanın kendisi + arka plan push'u; ör. Instagram'ın
// "Görmediğin bildirimlerin var" ile mesaj bildirimi). Kısa aralıkta gelen ikincisi gösterilmez.
const PREF_MERGE = "rigel.notifications.merge";
const MERGE_MS = 5000;
const lastShown = new Map();

class AlertsProxy {
  constructor(inner) {
    this.inner = inner;
    this.QueryInterface = ChromeUtils.generateQI([Ci.nsIAlertsService]);
  }

  showAlert(alert, listener) {
    const next = this.filter(alert, listener);
    if (next === null) return undefined;
    if (Services.env.get("RIGEL_NOTIF_DEBUG")) log(`gösterilen: title="${next.title}" text="${next.text}" image="${next.imageURL}"`);
    return this.inner.showAlert(next, listener);
  }

  /** Bildirimi döndürür; bastırılacaksa null. */
  filter(alert, listener) {
    let next = alert;
    try {
      const origin = webOrigin(alert.principal);
      if (origin && Services.prefs.getBoolPref(PREF_QUIET, false)) {
        log("sessiz: bildirim gösterilmedi");
        try { listener?.observe(null, "alertfinished", alert.cookie); } catch {}
        return null;
      }
      // Gizli pencere bildirimleri ve uzantı/sistem bildirimleri olduğu gibi geçer.
      if (origin && !alert.inPrivateBrowsing) {
        const cfg = effective(origin);
        const tab = cfg.tabOnly || cfg.hide ? openTabFor(origin) : null;
        if (cfg.tabOnly && !tab) {
          log(`bastırıldı (sekme kapalı): ${origin}`);
          // Bildirim nesnesi kapanmış sayılsın.
          try { listener?.observe(null, "alertfinished", alert.cookie); } catch {}
          return null;
        }
        if (Services.prefs.getBoolPref(PREF_MERGE, true)) {
          const now = Date.now();
          if (now - (lastShown.get(origin) ?? 0) < MERGE_MS) {
            log(`birleştirildi (art arda): ${origin}`);
            try { listener?.observe(null, "alertfinished", alert.cookie); } catch {}
            return null;
          }
          lastShown.set(origin, now);
        }
        if (cfg.hide) {
          const name = siteName(origin);
          next = cloneAlert(alert, `${name}: Yeni bildirim`, "", tab?.image || "");
          log(`içerik gizlendi: ${origin}`);
        }
      }
    } catch (e) {
      log(`süzme hatası, olduğu gibi gösteriliyor: ${e}`);
      next = alert;
    }
    return next;
  }

  showAlertWithCallbacks(alert, listener, ...rest) {
    const next = this.filter(alert, listener);
    if (next === null) return undefined;
    if (Services.env.get("RIGEL_NOTIF_DEBUG")) log(`gösterilen (callbacks): title="${next.title}" text="${next.text}" image="${next.imageURL}"`);
    return this.inner.showAlertWithCallbacks(next, listener, ...rest);
  }
  closeAlert(name, principal) { return this.inner.closeAlert(name, principal); }
  teardown() { return this.inner.teardown(); }
  pbmTeardown() { return this.inner.pbmTeardown(); }
  getHistory() {
    try {
      return this.inner.getHistory();
    } catch {
      // Linux'ta özgün hizmet geçmişi desteklemez; boş liste hatadan zararsızdır.
      return [];
    }
  }
  get isFullscreen() { return this.inner.isFullscreen; }
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  try {
    const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
    const inner = Cc[CONTRACT].getService(Ci.nsIAlertsService);
    const proxy = new AlertsProxy(inner);
    const factory = {
      QueryInterface: ChromeUtils.generateQI([Ci.nsIFactory]),
      createInstance(iid) { return proxy.QueryInterface(iid); },
    };
    registrar.registerFactory(CLASS_ID, "Rigel alerts proxy", CONTRACT, factory);
    log("alerts-service sarmalandı");
  } catch (e) {
    installed = false;
    log(`sarmalanamadı: ${e}`);
  }
}

install();

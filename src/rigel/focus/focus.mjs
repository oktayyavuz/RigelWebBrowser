// Odak oturumu: seçilen süre boyunca engel listesindeki sitelere (alt alan adları dahil) gezinti durdurulur ve
// Rigel engel sayfası açılır. Bitiş zamanı tercihte durur (yeniden başlatınca sürer), her pencerede geri sayım hapı var.
//
//   rigel.focus.blocklist  JSON ["instagram.com", …]     rigel.focus.endsAt  bitiş (ms, metin) ya da ""
//   Rigel.focus = { active(), remaining(), start({ minutes, sites }), end(), blocked(url), blocklist() }

import { el } from "../commands/ui.mjs";
import { Disposer } from "../zen/util.mjs";

const BLOCKLIST = "rigel.focus.blocklist";
const ENDS_AT = "rigel.focus.endsAt";
const LAST_MIN = "rigel.focus.minutes";
const BASE = "chrome://userscripts/content/";
const BLOCK_PAGE = BASE + "focus/blocked.html";
const SHEET = BASE + "focus/focus.css";
const DEFAULT_SITES = ["instagram.com", "youtube.com", "x.com", "reddit.com", "tiktok.com"];

const prefs = () => Services.prefs;

/** "https://www.Instagram.com/foo" → "instagram.com"; geçersizse "". */
export function normalizeSite(input) {
  let s = String(input ?? "").trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^www\./, "");
  s = s.split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(s) ? s : "";
}

export function parseSites(text) {
  const out = [];
  for (const part of String(text ?? "").split(/[\s,;]+/)) {
    const s = normalizeSite(part);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function readBlocklist() {
  try {
    const v = JSON.parse(prefs().getStringPref(BLOCKLIST, ""));
    if (Array.isArray(v)) return v.map(normalizeSite).filter(Boolean);
  } catch {}
  return [...DEFAULT_SITES];
}

/** Adres engel listesindeki bir siteye (ya da alt alanına) ait mi? */
export function hostBlocked(url, sites) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  return sites.some(s => h === s || h.endsWith("." + s));
}

export const endsAt = () => {
  const n = Number(prefs().getStringPref(ENDS_AT, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
export const isActive = () => endsAt() > Date.now();

export function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = n => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

export function blockPageUrl(target) {
  return `${BLOCK_PAGE}?u=${encodeURIComponent(target)}`;
}

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const Rigel = (win.Rigel ??= {});
  const P = prefs();
  const d = new Disposer();
  const toast = (t, o) => Rigel.toast?.(t, o);
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  if (root.hasAttribute("taskbartab")) return null;

  P.getDefaultBranch("").setStringPref(BLOCKLIST, JSON.stringify(DEFAULT_SITES));
  P.getDefaultBranch("").setStringPref(ENDS_AT, "");
  P.getDefaultBranch("").setIntPref(LAST_MIN, 25);
  win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);
  d.add(() => {
    try {
      win.windowUtils.removeSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);
    } catch {}
  });

  // --- Hap -----------------------------------------------------------------------------
  let chip = null;
  let timer = 0;
  let wasActive = isActive();
  let manualEnd = false;

  function ensureChip() {
    if (chip) return chip;
    const time = el(doc, "span", { class: "rgl-fc-time" });
    chip = el(doc, "button", {
      id: "rigel-focus-chip", type: "button", title: "Odak oturumu: bitirmek için tıkla",
      onclick: () => confirmEnd(),
    }, el(doc, "span", { class: "rgl-fc-dot" }), el(doc, "span", { class: "rgl-fc-label", text: "Odak" }), time);
    chip._time = time;
    root.append(chip);
    return chip;
  }
  function dropChip() {
    chip?.remove();
    chip = null;
  }

  function tick() {
    const left = endsAt() - Date.now();
    if (left <= 0) {
      finish(false);
      return;
    }
    const c = ensureChip();
    c._time.textContent = fmt(left);
    c.setAttribute("aria-label", `Odak oturumu, ${fmt(left)} kaldı`);
  }

  function schedule() {
    win.clearInterval(timer);
    timer = 0;
    if (isActive()) {
      root.setAttribute("rigel-focus", "");
      tick();
      timer = win.setInterval(tick, 1000);
    } else {
      root.removeAttribute("rigel-focus");
      dropChip();
    }
  }

  /** Oturumu bitirir (tercihi temizler); bitiş bildirimi pref gözlemcisinden gelir. */
  function finish(manual) {
    manualEnd = manual;
    if (P.prefHasUserValue(ENDS_AT)) P.clearUserPref(ENDS_AT);
    else onPref();
  }

  function enforceOpenTabs() {
    if (!isActive()) return;
    const sites = readBlocklist();
    for (const tab of win.gBrowser?.tabs ?? []) {
      if (tab.closing || tab.hasAttribute("pending") || !tab.linkedPanel) continue;
      const spec = tab.linkedBrowser?.currentURI?.spec ?? "";
      if (hostBlocked(spec, sites)) bounce(tab.linkedBrowser, spec);
    }
  }

  function onPref() {
    const active = isActive();
    schedule();
    if (active) enforceOpenTabs();
    if (wasActive && !active) {
      // Yalnız en son kullanılan pencere bildirir.
      if (Services.wm.getMostRecentWindow("navigator:browser") === win) {
        toast(manualEnd ? "Odak oturumu bitirildi" : "Odak oturumu tamamlandı");
      }
    } else if (!wasActive && active && Services.wm.getMostRecentWindow("navigator:browser") === win) {
      toast(`Odak oturumu başladı, ${fmt(endsAt() - Date.now())}`);
    }
    wasActive = active;
    manualEnd = false;
  }
  d.pref(ENDS_AT, onPref);

  // --- Engelleme -----------------------------------------------------------------------
  const redirecting = new WeakSet();
  function bounce(browser, target) {
    if (redirecting.has(browser)) return;
    redirecting.add(browser);
    win.setTimeout(() => redirecting.delete(browser), 500);
    try {
      browser.loadURI(Services.io.newURI(blockPageUrl(target)), {
        triggeringPrincipal: system,
        loadFlags: Ci.nsIWebNavigation.LOAD_FLAGS_REPLACE_HISTORY,
      });
    } catch (e) {
      dump(`[rigel] engel sayfası açılamadı: ${e}\n`);
    }
  }
  const listener = {
    onStateChange(browser, webProgress, request, flags) {
      const { STATE_START, STATE_IS_DOCUMENT } = Ci.nsIWebProgressListener;
      if (!webProgress.isTopLevel || !(flags & STATE_START) || !(flags & STATE_IS_DOCUMENT) || !isActive()) return;
      try {
        const spec = request.QueryInterface(Ci.nsIChannel).URI.spec;
        if (!hostBlocked(spec, readBlocklist())) return;
        request.cancel(Cr.NS_BINDING_ABORTED);
        bounce(browser, spec);
      } catch {}
    },
    // Aynı belge içi gezinti (tek sayfalık uygulamalar) için.
    onLocationChange(browser, webProgress, request, location, flags) {
      if (!webProgress.isTopLevel || !location || !isActive()) return;
      if (!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT)) return;
      if (hostBlocked(location.spec, readBlocklist())) bounce(browser, location.spec);
    },
  };
  win.gBrowser.addTabsProgressListener(listener);
  d.add(() => win.gBrowser.removeTabsProgressListener(listener));

  // --- Eylemler ------------------------------------------------------------------------
  async function confirmEnd() {
    const ok = await Rigel.dialog?.confirm({
      title: "Odak oturumunu bitir?", message: `${fmt(endsAt() - Date.now())} daha var. Engellenen siteler yeniden açılır.`,
      okLabel: "Oturumu bitir", cancelLabel: "Devam et", danger: true,
    });
    if (ok) finish(true);
    return !!ok;
  }

  function start({ minutes, sites } = {}) {
    const m = Math.round(Number(minutes));
    if (!Number.isFinite(m) || m < 1 || m > 24 * 60) throw new Error("Süre 1 ile 1440 dakika arasında olmalı");
    if (sites) {
      const list = (Array.isArray(sites) ? sites : parseSites(sites)).map(normalizeSite).filter(Boolean);
      P.setStringPref(BLOCKLIST, JSON.stringify([...new Set(list)]));
    }
    P.setIntPref(LAST_MIN, m);
    P.setStringPref(ENDS_AT, String(Date.now() + m * 60000));
    return endsAt();
  }

  async function startDialog() {
    if (isActive()) {
      toast(`Odak oturumu sürüyor, ${fmt(endsAt() - Date.now())} kaldı`);
      return;
    }
    const last = P.getIntPref(LAST_MIN, 25);
    const r = await Rigel.dialog?.form({
      title: "Odak oturumu başlat",
      message: "Süre boyunca engel listesindeki sitelere (alt alan adları dahil) gidilemez.",
      okLabel: "Başlat",
      fields: [
        { key: "dur", type: "pick", label: "Süre", custom: false, columns: 3, value: [25, 50, 90].includes(last) ? String(last) : "25",
          options: [{ value: "25", label: "25 dk" }, { value: "50", label: "50 dk" }, { value: "90", label: "90 dk" }] },
        { key: "own", type: "text", label: "Özel süre (dakika, isteğe bağlı)", placeholder: [25, 50, 90].includes(last) ? "örn. 40" : String(last), value: [25, 50, 90].includes(last) ? "" : String(last) },
        { key: "sites", type: "text", label: "Engellenecek siteler (virgülle ayır)", value: readBlocklist().join(", ") },
      ],
    });
    if (!r) return;
    const own = r.own.trim();
    const minutes = own ? Number(own.replace(",", ".")) : Number(r.dur);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 24 * 60) {
      toast("Süre geçersiz", { error: true });
      return;
    }
    const sites = parseSites(r.sites);
    if (!sites.length) {
      toast("Engellenecek en az bir site yaz", { error: true });
      return;
    }
    start({ minutes, sites });
  }

  Rigel.focus = {
    active: isActive,
    remaining: () => Math.max(0, endsAt() - Date.now()),
    start,
    end: () => finish(true),
    blocked: url => isActive() && hostBlocked(url, readBlocklist()),
    blocklist: readBlocklist,
    startDialog,
    confirmEnd,
  };
  d.add(() => {
    delete Rigel.focus;
  });

  // --- Komutlar ------------------------------------------------------------------------
  let registered = [];
  function registerCommands() {
    const reg = Rigel.commands;
    if (!reg) return false;
    const put = spec => {
      reg.register(spec);
      registered.push(spec.id);
    };
    put({
      id: "focus.start", label: "Odak oturumu başlat", icon: "moon", sub: "seçili siteleri süre boyunca engelle",
      keywords: "odak focus pomodoro konsantrasyon engelle", when: () => !isActive(), run: startDialog,
    });
    put({
      id: "focus.end", label: "Odak oturumunu bitir", icon: "close",
      sub: () => `${fmt(endsAt() - Date.now())} kaldı`, keywords: "odak focus bitir durdur", when: isActive, run: confirmEnd,
    });
    return true;
  }
  if (!registerCommands()) {
    d.on(win, "rigel:components-ready", () => registerCommands(), { once: true });
    let tries = 0;
    const t = win.setInterval(() => {
      if (registerCommands() || ++tries > 40) win.clearInterval(t);
    }, 250);
    d.add(() => win.clearInterval(t));
  }
  d.add(() => {
    for (const id of registered) Rigel.commands?.unregister?.(id);
  });

  schedule();
  if (isActive()) enforceOpenTabs();
  return {
    destroy() {
      win.clearInterval(timer);
      dropChip();
      root.removeAttribute("rigel-focus");
      d.run();
    },
  };
}

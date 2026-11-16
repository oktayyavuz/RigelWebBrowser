// Site paneli: adanın solundaki güvenlik/site simgesine tıklayınca açılır.
// Bağlantı durumu, site izinleri, yakınlaştırma, bildirim gizliliği, çerez ve site verisini temizleme.

import { createPopover, el, icon, say, webOrigin } from "./util.mjs";
import { tabUri, uriParts } from "../shell/common.mjs";
import { shownHost } from "../shell/urlsimple.mjs";

const SITES_PREF = "rigel.notifications.sites";
const PERMS = [
  ["camera", "Kamera"],
  ["microphone", "Mikrofon"],
  ["geo", "Konum"],
  ["desktop-notification", "Bildirimler"],
  ["autoplay-media", "Otomatik oynatma", "Engelle: sesli medya kendiliğinden başlamaz"],
  ["popup", "Açılır pencereler"],
];

// Bildirim gizliliği tercihi: { "<köken>": { hide, tabOnly } }; olmayan alan genel değeri izler (notifications.sys.mjs).
const sitesPref = () => {
  try {
    const v = JSON.parse(Services.prefs.getStringPref(SITES_PREF, "{}"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
const hideEffective = origin => {
  const own = sitesPref()[origin];
  return typeof own?.hide === "boolean" ? own.hide : Services.prefs.getBoolPref("rigel.notifications.hideContent", false);
};
function setHide(origin, hide) {
  const all = sitesPref();
  const own = all[origin] && typeof all[origin] === "object" ? all[origin] : {};
  all[origin] = { ...own, hide };
  Services.prefs.setStringPref(SITES_PREF, JSON.stringify(all));
}

/** Bağlantı durumu: simge adı, kısa etiket, ton. Web dışı sayfalarda da bir kimlik verir. */
export function securityOf(browser) {
  const uri = browser.currentURI;
  const spec = uri?.spec ?? "";
  const scheme = uri?.scheme ?? "";
  if (!spec || /^about:(blank|newtab|home)$/.test(spec)) return null;
  if (["about", "chrome", "resource", "moz-extension"].includes(scheme)) {
    return { kind: "internal", icon: "shield", text: "Rigel iç sayfası", tone: "ok" };
  }
  if (scheme === "file") return { kind: "local", icon: "info", text: "Yerel dosya", tone: "dim" };
  if (scheme !== "https" && scheme !== "http") return { kind: "other", icon: "info", text: scheme, tone: "dim" };
  let state = 0;
  try { state = browser.securityUI?.state ?? 0; } catch {}
  const W = Ci.nsIWebProgressListener;
  if (scheme === "https") {
    if (state & W.STATE_IS_BROKEN) return { kind: "broken", icon: "warn", text: "Bağlantı tam güvenli değil (karışık içerik ya da sertifika)", tone: "warn" };
    if (state & W.STATE_IS_INSECURE) return { kind: "insecure", icon: "lockOpen", text: "Bağlantı güvenli değil", tone: "bad" };
    return { kind: "secure", icon: "lock", text: "Bağlantı güvenli (HTTPS)", tone: "ok" };
  }
  return { kind: "insecure", icon: "lockOpen", text: "Bağlantı güvenli değil (HTTP)", tone: "bad" };
}

export function createSite(win, d, { island, beforeOpen }) {
  const doc = win.document;
  const { gBrowser } = win;
  const SP = win.SitePermissions ?? ChromeUtils.importESModule("resource:///modules/SitePermissions.sys.mjs").SitePermissions;
  const pop = createPopover(win, d, {
    cls: "rigel-sp",
    onClose: () => {
      btn.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
    },
  });

  const btn = el(doc, "button", {
    class: "rigel-siteid", "aria-label": "Site paneli", "aria-haspopup": "dialog", "aria-expanded": "false",
    onmousedown: e => e.stopPropagation(),
    onclick: e => { e.stopPropagation(); toggle(); },
  });
  let lastIcon = "";

  /** Düğmenin simgesini seçili sekmeye göre günceller. */
  function update() {
    const sec = securityOf(gBrowser.selectedBrowser);
    btn.hidden = !sec;
    if (!sec) {
      lastIcon = "";
      return;
    }
    btn.dataset.tone = sec.tone;
    btn.title = `${sec.text}\nTıkla: site paneli`;
    if (lastIcon !== sec.icon) {
      lastIcon = sec.icon;
      btn.replaceChildren(icon(doc, sec.icon, 15));
    }
  }

  // --- Panel içeriği ------------------------------------------------------------------------
  let reloadHint = false;
  let confirming = false;

  function permRow(id, label, hint) {
    const browser = gBrowser.selectedBrowser;
    const principal = browser.contentPrincipal;
    let cur = SP.UNKNOWN;
    let def = SP.UNKNOWN;
    try {
      def = SP.getDefault(id);
      cur = SP.getForPrincipal(principal, id, browser).state;
    } catch {}
    const allow = cur === SP.ALLOW;
    const block = cur === SP.BLOCK && def !== SP.BLOCK;
    const set = state => {
      try {
        if (state === null) SP.removeFromPrincipal(principal, id, browser);
        else SP.setForPrincipal(principal, id, state, SP.SCOPE_PERSISTENT, browser);
      } catch (e) {
        win.console.error("[rigel] izin", e);
        say(win, "İzin değiştirilemedi", true);
        return;
      }
      reloadHint = true;
      render();
    };
    const chip = (text, on, fn, title) => el(doc, "button", {
      class: "sp-chip" + (on ? " on" : ""), "aria-pressed": String(on), title: title ?? "", onclick: fn,
    }, text);
    return el(doc, "div", { class: "sp-perm", role: "group", "aria-label": label },
      el(doc, "span", { class: "sp-pl", text: label, title: hint ?? "" }),
      el(doc, "span", { class: "sp-chips" },
        chip("Varsayılan", !allow && !block, () => set(null), "Siteye özel ayarı kaldır"),
        chip("İzin ver", allow, () => set(SP.ALLOW)),
        chip("Engelle", block, () => set(SP.BLOCK), hint)));
  }

  function zoomRow() {
    const pct = () => Math.round((gBrowser.selectedBrowser.fullZoom || 1) * 100);
    return el(doc, "div", { class: "sp-row sp-zoom" },
      el(doc, "span", { class: "sp-pl", text: "Yakınlaştırma" }),
      el(doc, "span", { class: "sp-zc" },
        el(doc, "button", { class: "sp-zb", title: "Uzaklaştır", "aria-label": "Uzaklaştır", onclick: () => win.FullZoom.reduce() }, icon(doc, "minus", 14)),
        el(doc, "button", { class: "sp-zv", title: "Sıfırla (%100)", onclick: () => win.FullZoom.reset() }, `%${pct()}`),
        el(doc, "button", { class: "sp-zb", title: "Yakınlaştır", "aria-label": "Yakınlaştır", onclick: () => win.FullZoom.enlarge() }, icon(doc, "plus", 14))));
  }

  const switchRow = (label, on, fn, hint) => el(doc, "button", {
    class: "sp-row sp-sw", role: "switch", "aria-checked": String(on), title: hint ?? "", onclick: fn,
  }, el(doc, "span", { class: "sp-pl", text: label }), el(doc, "span", { class: "sw" + (on ? " on" : "") }, el(doc, "i")));

  const actionRow = (ico, label, fn, cls = "") =>
    el(doc, "button", { class: `sp-row sp-act ${cls}`, onclick: fn }, icon(doc, ico, 15), el(doc, "span", { text: label }));

  function clearData(host) {
    let base = host;
    try { base = Services.eTLD.getBaseDomainFromHost(host); } catch {}
    const C = Ci.nsIClearDataService;
    const flags = C.CLEAR_COOKIES | C.CLEAR_DOM_STORAGES;
    return new Promise(resolve => {
      const cb = { onDataDeleted: code => resolve(code) };
      try {
        if (base === host && /^[\d.:[\]]+$|^localhost$/.test(host)) Services.clearData.deleteDataFromHost(host, true, flags, cb);
        else Services.clearData.deleteDataFromBaseDomain(base, true, flags, cb);
      } catch (e) {
        win.console.error("[rigel] site verisi", e);
        resolve(1);
      }
    });
  }

  function render() {
    const node = pop.node;
    if (!node) return;
    const hadFocus = node.contains(doc.activeElement);
    const browser = gBrowser.selectedBrowser;
    const tab = gBrowser.selectedTab;
    const sec = securityOf(browser);
    const uri = tabUri(tab);
    const host = uriParts(uri).host;
    const origin = webOrigin(browser);
    // Port içermeyen gerçek konak (temizleme ve eTLD hesabı için); uriParts().host görüntü içindir.
    let bareHost = host;
    try { bareHost = browser.currentURI.host || host; } catch {}
    const kids = [];
    kids.push(el(doc, "div", { class: "sp-head" },
      el(doc, "span", { class: "sp-ico", "data-tone": sec?.tone ?? "dim" }, icon(doc, sec?.icon ?? "info", 18)),
      el(doc, "span", { class: "sp-ht" },
        el(doc, "span", { class: "sp-host", text: shownHost(uri, host) || host || uri?.spec || "" }),
        el(doc, "span", { class: "sp-sec", "data-tone": sec?.tone ?? "dim", text: sec?.text ?? "" }))));
    if (origin) {
      kids.push(el(doc, "div", { class: "sp-sect", text: "İzinler" }));
      for (const [id, label, hint] of PERMS) kids.push(permRow(id, label, hint));
      kids.push(el(doc, "div", { class: "sp-sect", text: "Bu site" }));
      kids.push(zoomRow());
      kids.push(switchRow("Bildirim içeriğini gizle", hideEffective(origin), () => {
        setHide(origin, !hideEffective(origin));
        render();
      }, "Bu sitenin bildirimlerinde başlık ve metin gösterilmez"));
      // "Asla uyutma" listesi (Ayarlar › Bellek, rigel.memory.neverSites): alan adı üzerinden, alt alan adları kapsanır.
      const mem = win.Rigel?.memory;
      if (mem?.isNever && mem?.toggleNever && bareHost && !/^[\d.:[\]]+$/.test(bareHost)) {
        kids.push(switchRow("Bu siteyi hiç uyutma", !!mem.isNever(bareHost), () => {
          if (mem.isNever(bareHost)) {
            const h = bareHost.toLowerCase().replace(/^www\./, "");
            // Kapsayan kayıtları (kendisi ya da üst alan adı) listeden çıkar.
            for (const s of mem.neverSites?.() ?? []) if (h === s || h.endsWith("." + s)) mem.toggleNever(s);
          } else {
            mem.toggleNever(bareHost);
          }
          render();
        }, "Bu alan adının sekmeleri bellek için uyutulmaz"));
      }
      if (confirming) {
        kids.push(el(doc, "div", { class: "sp-confirm", role: "alertdialog" },
          el(doc, "span", { class: "sp-ct", text: `${bareHost} ve alt alan adlarının çerezleri ile site verisi silinsin mi? Bu işlem geri alınamaz; sitedeki oturumun kapanabilir.` }),
          el(doc, "span", { class: "sp-cb" },
            el(doc, "button", {
              class: "sp-btn danger",
              onclick: async () => {
                confirming = false;
                await clearData(bareHost);
                reloadHint = true;
                say(win, "Site verisi temizlendi");
                render();
              },
            }, "Temizle"),
            el(doc, "button", { class: "sp-btn", onclick: () => { confirming = false; render(); } }, "Vazgeç"))));
      } else {
        kids.push(actionRow("trash", "Çerezleri ve site verisini temizle", () => { confirming = true; render(); }, "danger"));
      }
    }
    if (reloadHint) {
      kids.push(el(doc, "div", { class: "sp-reload" },
        el(doc, "span", { text: "Değişiklikler için sayfayı yenile" }),
        el(doc, "button", { class: "sp-btn", onclick: () => { gBrowser.reloadTab(tab); pop.close(); } }, "Yenile")));
    }
    kids.push(actionRow("external", "Tüm site ayarları", () => {
      pop.close();
      if (win.Rigel?.settings?.open) win.Rigel.settings.open("izinler");
      else win.openPreferences?.("privacy");
    }, "link"));
    node.replaceChildren(...kids);
    if (hadFocus) node.focus({ preventScroll: true });
    pop.place(anchor(), { align: "start", width: node.offsetWidth });
  }

  const anchor = () => (btn.isConnected && !btn.hidden ? btn : island);

  function open() {
    if (pop.isOpen() || pop.justClosed()) return;
    if (!securityOf(gBrowser.selectedBrowser)) return;
    confirming = false;
    reloadHint = false;
    beforeOpen?.();
    pop.open(btn);
    btn.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    render();
    pop.show(anchor(), { align: "start" });
  }
  function toggle() {
    if (pop.isOpen() || pop.justClosed()) pop.close();
    else open();
  }

  // Panel açıkken yakınlaştırma değişimi yansısın.
  d.on(win, "FullZoomChange", () => { if (pop.isOpen()) win.setTimeout(render, 0); }, true);

  return { node: btn, update, open, toggle, close: pop.close, isOpen: pop.isOpen };
}

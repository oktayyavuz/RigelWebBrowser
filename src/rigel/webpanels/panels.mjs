// Web panelleri: sık kullanılan siteler (WhatsApp, Gemini…) tarayıcı alanının sağ kenarında dar bir simge
// şeridinde durur; simgeye tıklayınca yanda yeniden boyutlanabilir bir panel açılır. Panel, sekmelerle aynı
// kullanıcı bağlamında (oturumlar açık kalır) çalışan gerçek bir <browser>'dır.
//
// - Kayıt: rigel.webpanels (JSON [{ id, url, title, width, mobile, muted, live }]), şerit görünürlüğü
//   rigel.webpanels.rail. Panel gizlenince tarayıcı yok edilmez (durum korunur); "Uyut" belleği boşaltır.
// - Rozet: panel sayfasının başlığındaki "(3) WhatsApp" biçiminden okunur.
// - Mobil görünüm: panel başına isteğe bağlı mobil kullanıcı aracısı.
//
//   Rigel.webpanels.list() / add(url, title?) / remove(id) / open(id) / close() / toggleRail() / sleep(id) / badge(id)

import { el, icon, favicon, hostOf } from "../commands/ui.mjs";
import { Disposer } from "../zen/util.mjs";

const PREF = "rigel.webpanels";
const RAIL_PREF = "rigel.webpanels.rail";
const SHEET = "chrome://userscripts/content/webpanels/panels.css";
const SVG = "http://www.w3.org/2000/svg";
const MOBILE_UA = "Mozilla/5.0 (Android 14; Mobile; rv:161.0) Gecko/161.0 Firefox/161.0";
const MIN_W = 300;
const DEFAULT_W = 380;

const EXTRA = {
  phone: '<rect x="7" y="3.5" width="10" height="17" rx="2.5"/><path d="M11 17.5h2"/>',
  external: '<path d="M13.5 5H19v5.5M19 5l-8 8M18 14v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 18V8a1.5 1.5 0 0 1 1.5-1.5H10"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 11v5M13.5 11v5"/>',
  rail: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M16 4.5v15"/>',
};
const parsed = new Map();
function ic(doc, name, size = 16) {
  if (!EXTRA[name]) return icon(doc, name, size);
  const svg = doc.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({
    width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
  })) svg.setAttribute(k, v);
  let nodes = parsed.get(name);
  if (!nodes) {
    nodes = [...new DOMParser().parseFromString(`<svg xmlns="${SVG}">${EXTRA[name]}</svg>`, "image/svg+xml").documentElement.childNodes];
    parsed.set(name, nodes);
  }
  for (const n of nodes) svg.append(doc.importNode(n, true));
  return svg;
}

function setMuted(b, on) {
  const mc = b.browsingContext?.mediaController;
  if (on) mc?.mute();
  else mc?.unmute();
}

const newId = () => "p-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/** Adres çubuğuna yazılabilecek girdiden http(s) adresi çıkarır; olmazsa "". */
export function normalizeUrl(input) {
  let s = String(input ?? "").trim();
  if (!s || /\s/.test(s)) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") && u.hostname !== "localhost" && !u.hostname.endsWith(".localhost")) return "";
    return u.href;
  } catch {
    return "";
  }
}

/** "(3) WhatsApp" → 3; "(99+) ..." → 99; yoksa 0. */
export function badgeFromTitle(title) {
  const m = /^\s*[([](\d{1,4})\+?[)\]]/.exec(String(title ?? ""));
  return m ? Number(m[1]) : 0;
}
const cleanTitle = t => String(t ?? "").replace(/^\s*[([]\d{1,4}\+?[)\]]\s*/, "").trim();

function read() {
  try {
    const v = JSON.parse(Services.prefs.getStringPref(PREF, "[]"));
    if (!Array.isArray(v)) return [];
    return v.filter(p => p && typeof p.id === "string" && normalizeUrl(p.url)).map(p => ({
      id: p.id, url: normalizeUrl(p.url), title: String(p.title || hostOf(p.url) || "Panel").slice(0, 40),
      width: Math.max(MIN_W, Math.min(900, Number(p.width) || DEFAULT_W)),
      mobile: !!p.mobile, muted: !!p.muted, live: !!p.live,
    }));
  } catch {
    return [];
  }
}

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const d = new Disposer();
  const { Rigel } = win;
  const toast = (t, o) => Rigel.toast?.(t, o);
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  const isPrivate = win.PrivateBrowsingUtils?.isWindowPrivate(win) ?? false;

  Services.prefs.getDefaultBranch("").setStringPref(PREF, "[]");
  Services.prefs.getDefaultBranch("").setBoolPref(RAIL_PREF, false);
  win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);

  let panels = read();
  let openId = "";
  let lastWritten = "";
  const browsers = new Map(); // panel kimliği → { b, progress, listener }
  const badges = new Map(); // panel kimliği → sayı

  // --- Kalıcılık -----------------------------------------------------------------------
  function save() {
    lastWritten = JSON.stringify(panels.map(({ id, url, title, width, mobile, muted, live }) => ({ id, url, title, width, mobile, muted, live })));
    Services.prefs.setStringPref(PREF, lastWritten);
  }
  const byId = id => panels.find(p => p.id === id);

  // --- Kabuk öğeleri -------------------------------------------------------------------
  const railList = el(doc, "div", { class: "rgl-wp-list" });
  const addBtn = el(doc, "button", { class: "rgl-wp-add", title: "Panele site ekle", "aria-label": "Panele site ekle", onclick: () => promptAdd() }, ic(doc, "plus", 16));
  const rail = el(doc, "div", { id: "rigel-wp-rail", role: "toolbar", "aria-orientation": "vertical", "aria-label": "Web panelleri" }, railList, addBtn);

  const bar = el(doc, "div", { class: "rgl-wp-bar" });
  const grip = el(doc, "div", { class: "rgl-wp-grip", title: "Genişliği ayarla" });
  const stack = doc.createXULElement("vbox");
  stack.className = "rgl-wp-stack";
  stack.setAttribute("flex", "1");
  const panel = doc.createXULElement("vbox");
  panel.id = "rigel-wp-panel";
  panel.hidden = true;
  panel.append(grip, bar, stack);

  const host = doc.getElementById("browser");
  host?.append(panel, rail);
  d.add(() => {
    panel.remove();
    rail.remove();
  });

  const railOn = () => Services.prefs.getBoolPref(RAIL_PREF, false);
  function syncRail() {
    const on = railOn();
    rail.hidden = !on;
    root.toggleAttribute("rigel-wp-rail", on);
    if (!on && openId) closePanel();
  }

  // --- Simgeler ve rozetler ------------------------------------------------------------
  function siteIcon(p, size = 18) {
    const wrap = el(doc, "span", { class: "rgl-fav rgl-wp-ico" });
    wrap.style.width = wrap.style.height = size + "px";
    const letter = () => {
      wrap.replaceChildren(el(doc, "span", { class: "rgl-wp-letter", text: (p.title || "?").trim().charAt(0).toUpperCase() }));
    };
    const origin = new URL(p.url).origin;
    const img = el(doc, "img", { width: size, height: size, alt: "", draggable: "false" });
    img.addEventListener("error", letter, { once: true });
    img.src = `${origin}/favicon.ico`;
    // Places'te kayıtlı simge varsa o kullanılır (site kendi simgesini <link> ile veriyorsa).
    win.PlacesUtils?.favicons?.getFaviconForPage(Services.io.newURI(p.url)).then(f => {
      if (f?.uri && img.isConnected) img.src = f.uri.spec;
    }, () => {});
    wrap.append(img);
    return wrap;
  }

  function renderRail() {
    railList.replaceChildren();
    for (const p of panels) {
      const n = badges.get(p.id) || 0;
      const b = el(doc, "button", {
        class: "rgl-wp-btn", "data-id": p.id, title: p.title + (n ? ` (${n})` : ""), "aria-label": p.title,
        "aria-pressed": String(openId === p.id),
        onclick: () => togglePanel(p.id),
        oncontextmenu: e => {
          e.preventDefault();
          e.stopPropagation();
          openRailMenu(e, p.id);
        },
        onauxclick: e => {
          if (e.button === 1) sleep(p.id);
        },
      }, siteIcon(p), n ? el(doc, "span", { class: "rgl-wp-badge", text: n > 99 ? "99+" : String(n) }) : null);
      b.toggleAttribute("data-live", browsers.has(p.id));
      b.toggleAttribute("data-open", openId === p.id);
      railList.append(b);
    }
  }

  function setBadge(id, n) {
    if ((badges.get(id) || 0) === n) return;
    if (n) badges.set(id, n);
    else badges.delete(id);
    renderRail();
    win.dispatchEvent(new CustomEvent("rigel:webpanel-badge", { detail: { id, count: n } }));
  }

  // --- Tarayıcılar ---------------------------------------------------------------------
  function ensureBrowser(p) {
    let entry = browsers.get(p.id);
    if (entry) return entry.b;
    const b = doc.createXULElement("browser");
    for (const [k, v] of Object.entries({
      type: "content", remote: "true", maychangeremoteness: "true", messagemanagergroup: "browsers",
      autoscroll: "false", nodefaultsrc: "true", tooltip: "aHTMLTooltip", context: "contentAreaContextMenu",
      flex: "1", class: "rgl-wp-browser", "data-panel": p.id,
    })) b.setAttribute(k, v);
    b.hidden = openId !== p.id;
    stack.append(b);
    entry = { b };
    browsers.set(p.id, entry);
    try {
      if (p.mobile) b.browsingContext.customUserAgent = MOBILE_UA;
    } catch (e) {
      dump(`[rigel] panel kullanıcı aracısı: ${e}\n`);
    }
    try {
      if (p.muted) setMuted(b, true);
    } catch {}
    const listener = {
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
      onLocationChange: () => win.setTimeout(() => {
        if (p.muted && !b.audioMuted) setMuted(b, true);
        pollTitle(p.id);
        renderBar();
      }, 0),
      onStateChange: (_wp, _req, flags) => {
        const { STATE_STOP, STATE_IS_DOCUMENT } = Ci.nsIWebProgressListener;
        if ((flags & STATE_STOP) && (flags & STATE_IS_DOCUMENT)) pollTitle(p.id);
      },
    };
    try {
      b.webProgress.addProgressListener(listener, Ci.nsIWebProgress.NOTIFY_LOCATION | Ci.nsIWebProgress.NOTIFY_STATE_DOCUMENT);
      entry.listener = listener;
    } catch {}
    const onTitle = () => pollTitle(p.id);
    b.addEventListener("pagetitlechanged", onTitle);
    b.addEventListener("DOMTitleChanged", onTitle);
    b.fixupAndLoadURIString(p.url, { triggeringPrincipal: system });
    if (!p.live) {
      p.live = true;
      save();
    }
    renderRail();
    return b;
  }

  function destroyBrowser(id) {
    const entry = browsers.get(id);
    if (!entry) return;
    try {
      entry.b.webProgress?.removeProgressListener(entry.listener);
    } catch {}
    entry.b.remove();
    browsers.delete(id);
    badges.delete(id);
  }

  function pollTitle(id) {
    const entry = browsers.get(id);
    const p = byId(id);
    if (!entry || !p) return;
    let title = "";
    try {
      title = entry.b.contentTitle ?? "";
    } catch {}
    setBadge(id, badgeFromTitle(title));
    const clean = cleanTitle(title);
    // Ad hiç özelleştirilmediyse (alan adı) sayfa başlığı ad olur.
    if (clean && p.title === (hostOf(p.url) || p.title) && clean.length <= 40 && clean !== p.title) {
      p.title = clean;
      save();
      renderRail();
      if (openId === id) renderBar();
    }
  }

  // --- Şerit sağ tık menüsü -------------------------------------------------------------
  let railMenu = null;
  function closeRailMenu() {
    if (!railMenu) return;
    railMenu.remove();
    railMenu = null;
    win.removeEventListener("mousedown", onRailMenuOutside, true);
    win.removeEventListener("keydown", onRailMenuKey, true);
    win.removeEventListener("blur", closeRailMenu);
  }
  function onRailMenuOutside(e) {
    if (railMenu && !railMenu.contains(e.target)) closeRailMenu();
  }
  function onRailMenuKey(e) {
    if (railMenu && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeRailMenu();
    }
  }
  d.add(closeRailMenu);

  function toggleMute(p) {
    const b = browsers.get(p.id)?.b;
    p.muted = !p.muted;
    if (b) setMuted(b, p.muted);
    save();
    if (openId === p.id) renderBar();
  }
  function toggleMobile(p) {
    const b = browsers.get(p.id)?.b;
    p.mobile = !p.mobile;
    save();
    if (b) {
      try { b.browsingContext.customUserAgent = p.mobile ? MOBILE_UA : ""; } catch {}
      b.reload();
    }
    if (openId === p.id) renderBar();
  }

  function openRailMenu(e, id) {
    closeRailMenu();
    const p = byId(id);
    if (!p) return;
    const b = browsers.get(p.id)?.b;
    const live = !!b;
    const items = [
      { label: openId === p.id ? "Paneli gizle" : "Paneli aç", icon: "rail", run: () => togglePanel(p.id) },
      live && { label: "Yenile", icon: "reload", run: () => b.reload() },
      { label: "Sekmede aç", icon: "external", run: () => win.openTrustedLinkIn(b?.currentURI?.spec || p.url, "tab") },
      { label: "Adresi kopyala", icon: "link", run: () => {
        Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(b?.currentURI?.spec || p.url);
        toast("Adres kopyalandı");
      } },
      { label: p.mobile ? "Masaüstü görünümü" : "Mobil görünüm", icon: "phone", run: () => toggleMobile(p) },
      { label: p.muted ? "Sesi aç" : "Sesi kapat", icon: p.muted ? "volume" : "volumeOff", run: () => toggleMute(p) },
      live && { label: "Uyut (belleği boşalt)", icon: "moon", run: () => sleep(p.id) },
      { label: "Panelden kaldır", icon: "trash", danger: true, run: () => confirmRemove(p.id) },
    ].filter(Boolean);
    railMenu = el(doc, "div", { class: "rgl-menu", role: "menu" });
    for (const a of items) {
      if (a.danger) railMenu.append(el(doc, "span", { class: "sep" }));
      railMenu.append(el(doc, "button", {
        role: "menuitem", class: a.danger ? "danger" : "",
        onclick: ev => {
          ev.stopPropagation();
          closeRailMenu();
          a.run();
        },
      }, ic(doc, a.icon, 15), el(doc, "span", { class: "l", text: a.label })));
    }
    doc.documentElement.append(railMenu);
    const r = railMenu.getBoundingClientRect();
    railMenu.style.left = Math.max(6, Math.min(e.clientX - r.width, win.innerWidth - r.width - 6)) + "px";
    railMenu.style.top = Math.max(6, Math.min(e.clientY, win.innerHeight - r.height - 6)) + "px";
    win.addEventListener("mousedown", onRailMenuOutside, true);
    win.addEventListener("keydown", onRailMenuKey, true);
    win.addEventListener("blur", closeRailMenu);
  }

  // --- Panel çubuğu ---------------------------------------------------------------------
  function renderBar() {
    const p = byId(openId);
    bar.replaceChildren();
    if (!p) return;
    const b = browsers.get(p.id)?.b;
    const tool = (name, title, fn, { on = false, disabled = false } = {}) => {
      const t = el(doc, "button", { class: "rgl-wp-tool", title, "aria-label": title, "aria-pressed": on ? "true" : null, onclick: fn }, ic(doc, name, 15));
      t.disabled = disabled;
      return t;
    };
    let canBack = false;
    try {
      canBack = !!b?.canGoBack;
    } catch {}
    const muted = !!b?.audioMuted;
    bar.append(
      el(doc, "span", { class: "rgl-wp-name", title: p.url, text: p.title }),
      tool("back", "Geri", () => b?.goBack(), { disabled: !canBack }),
      tool("reload", "Yenile", () => b?.reload()),
      tool("external", "Sekmede aç", () => {
        win.openTrustedLinkIn(b?.currentURI?.spec || p.url, "tab");
      }),
      tool(muted ? "volumeOff" : "volume", muted ? "Sesi aç" : "Sesi kapat", () => {
        if (!b) return;
        setMuted(b, !b.audioMuted);
        p.muted = !!b.audioMuted;
        save();
        renderBar();
      }, { on: muted }),
      tool("phone", p.mobile ? "Masaüstü görünümüne geç" : "Mobil görünüme geç", () => {
        p.mobile = !p.mobile;
        save();
        try {
          b.browsingContext.customUserAgent = p.mobile ? MOBILE_UA : "";
        } catch {}
        b?.reload();
        renderBar();
      }, { on: p.mobile }),
      tool("moon", "Uyut (belleği boşalt)", () => sleep(p.id)),
      tool("trash", "Panelden kaldır", () => confirmRemove(p.id)),
      tool("close", "Paneli gizle", () => closePanel()),
    );
  }

  // --- Açma / kapama -------------------------------------------------------------------
  function applyWidth(p) {
    panel.style.width = p.width + "px";
  }

  function openPanel(id, { focus = true } = {}) {
    const p = byId(id);
    if (!p) return false;
    if (!railOn()) Services.prefs.setBoolPref(RAIL_PREF, true);
    openId = id;
    ensureBrowser(p);
    for (const [bid, e] of browsers) e.b.hidden = bid !== id;
    applyWidth(p);
    panel.hidden = false;
    root.setAttribute("rigel-wp-open", "");
    renderBar();
    renderRail();
    if (focus) win.setTimeout(() => browsers.get(id)?.b.focus(), 0);
    return true;
  }

  function closePanel() {
    if (!openId && panel.hidden) return;
    openId = "";
    panel.hidden = true;
    root.removeAttribute("rigel-wp-open");
    for (const e of browsers.values()) e.b.hidden = true;
    renderRail();
  }

  const togglePanel = id => (openId === id ? closePanel() : openPanel(id));

  function sleep(id) {
    const p = byId(id);
    if (!p) return;
    if (openId === id) closePanel();
    destroyBrowser(id);
    p.live = false;
    save();
    renderRail();
  }

  // --- Ekle / kaldır -------------------------------------------------------------------
  function add(input, title) {
    const url = normalizeUrl(input);
    if (!url) {
      toast("Geçerli bir site adresi yaz", { error: true });
      return null;
    }
    const origin = new URL(url);
    const existing = panels.find(p => new URL(p.url).host === origin.host);
    if (existing) {
      openPanel(existing.id);
      return existing;
    }
    const name = String(title || "").trim() || origin.hostname.replace(/^www\./, "");
    const p = { id: newId(), url, title: name.slice(0, 40), width: DEFAULT_W, mobile: false, muted: false, live: false };
    panels.push(p);
    save();
    if (!railOn()) Services.prefs.setBoolPref(RAIL_PREF, true);
    openPanel(p.id);
    toast(`${p.title} panele eklendi`);
    return p;
  }

  function remove(id) {
    const p = byId(id);
    if (!p) return false;
    if (openId === id) closePanel();
    destroyBrowser(id);
    panels = panels.filter(x => x.id !== id);
    save();
    renderRail();
    refreshCommands();
    return true;
  }

  async function confirmRemove(id) {
    const p = byId(id);
    if (!p) return;
    const ok = await win.Rigel.dialog?.confirm({ title: "Panelden kaldır", message: `"${p.title}" panelden kaldırılsın mı?`, okLabel: "Kaldır", danger: true });
    if (ok) remove(id);
  }

  async function promptAdd() {
    const value = await win.Rigel.dialog?.prompt({
      title: "Panele site ekle", label: "Site adresi", placeholder: "web.whatsapp.com", okLabel: "Ekle", required: true,
    });
    if (value) add(value);
  }

  function addCurrent() {
    const b = win.gBrowser.selectedBrowser;
    const spec = b.currentURI?.spec ?? "";
    if (!/^https?:/.test(spec)) return toast("Bu sayfa panele eklenemez", { error: true });
    return add(new URL(spec).origin + "/", win.gBrowser.selectedTab.label);
  }

  // --- Yeniden boyutlandırma ------------------------------------------------------------
  grip.addEventListener("pointerdown", e => {
    const p = byId(openId);
    if (!p || e.button !== 0) return;
    e.preventDefault();
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {}
    const startX = e.clientX;
    const startW = p.width;
    const maxW = () => Math.max(MIN_W, Math.min(900, Math.round(win.innerWidth * 0.65)));
    panel.setAttribute("data-resizing", "");
    const move = ev => {
      p.width = Math.max(MIN_W, Math.min(maxW(), Math.round(startW + startX - ev.clientX)));
      applyWidth(p);
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      panel.removeAttribute("data-resizing");
      save();
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });

  // --- Komutlar ---------------------------------------------------------------------------
  let lastIds = [];
  function refreshCommands() {
    const reg = Rigel.commands;
    if (!reg) return;
    const ids = new Set();
    const put = spec => {
      ids.add(spec.id);
      reg.register(spec);
    };
    const pageUrl = () => {
      const s = win.gBrowser?.selectedBrowser?.currentURI?.spec ?? "";
      return /^https?:/.test(s) ? s : "";
    };
    put({
      id: "webpanels.toggle", label: () => (railOn() ? "Web panel şeridini gizle" : "Web panel şeridini göster"), icon: "rail",
      keys: ["Ctrl+Alt+E"], bind: true, sub: "WhatsApp, Gemini gibi siteleri yanda tut", keywords: "web panel yan çubuk sidebar şerit",
      run: () => Services.prefs.setBoolPref(RAIL_PREF, !railOn()),
    });
    put({
      id: "webpanels.add", label: () => `Panele ekle: ${hostOf(pageUrl())}`, icon: "plus", sub: "bu siteyi yan panelde tut",
      keywords: "panele ekle web panel yan site", when: () => !!pageUrl() && !panels.some(p => hostOf(p.url) === hostOf(pageUrl())),
      run: addCurrent,
    });
    put({ id: "webpanels.addUrl", label: "Panele site ekle…", icon: "plus", keywords: "panele ekle web panel adres", run: promptAdd });
    put({
      id: "webpanels.sleepAll", label: "Panelleri uyut", icon: "moon", sub: "panel sayfalarının belleğini boşalt",
      keywords: "panel uyut bellek", when: () => browsers.size > 0, run: () => [...browsers.keys()].forEach(sleep),
    });
    for (const p of panels) {
      put({
        id: `webpanels.open.${p.id}`, label: () => `Panel: ${byId(p.id)?.title ?? p.title}`, icon: "rail",
        sub: () => (openId === p.id ? "açık" : badges.get(p.id) ? `${badges.get(p.id)} okunmamış` : ""),
        keywords: "web panel yan " + hostOf(p.url), run: () => togglePanel(p.id),
      });
    }
    for (const id of lastIds) if (!ids.has(id)) reg.unregister?.(id);
    lastIds = [...ids];
  }

  // --- Tercih değişimi (başka pencere / ayar) -------------------------------------------
  d.pref(RAIL_PREF, () => {
    syncRail();
    refreshCommands();
  });
  d.pref(PREF, () => {
    if (Services.prefs.getStringPref(PREF, "[]") === lastWritten) return;
    const next = read();
    for (const old of panels) if (!next.some(n => n.id === old.id)) {
      if (openId === old.id) closePanel();
      destroyBrowser(old.id);
    }
    for (const n of next) {
      const cur = panels.find(p => p.id === n.id);
      if (cur) n.live = cur.live;
    }
    panels = next;
    if (openId && byId(openId)) applyWidth(byId(openId));
    renderRail();
    renderBar();
    refreshCommands();
  });

  const onReady = () => refreshCommands();
  win.addEventListener("rigel:components-ready", onReady);
  d.add(() => win.removeEventListener("rigel:components-ready", onReady));

  syncRail();
  renderRail();
  refreshCommands();
  // Önceki oturumda açık olan paneller arka planda yüklenir (rozetler için); özel pencerede hiçbiri.
  const boot = win.setTimeout(() => {
    if (isPrivate) return;
    for (const p of panels) if (p.live) ensureBrowser(p);
  }, 2500);
  d.add(() => win.clearTimeout(boot));

  const api = {
    list: () => panels.map(p => ({ ...p })),
    add, remove, sleep, addCurrent,
    open: id => openPanel(id),
    close: closePanel,
    toggle: togglePanel,
    toggleRail: () => Services.prefs.setBoolPref(RAIL_PREF, !railOn()),
    badge: id => badges.get(id) || 0,
    isOpen: () => openId,
  };
  Rigel.webpanels = api;
  return {
    destroy() {
      d.run();
      for (const id of [...browsers.keys()]) destroyBrowser(id);
      if (Rigel.webpanels === api) delete Rigel.webpanels;
    },
  };
}

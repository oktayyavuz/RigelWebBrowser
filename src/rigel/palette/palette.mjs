// Palet: tek kutuda adres, web araması, hesap ve birim dönüştürme, açık/kapatılan sekmeler, yer imi/geçmiş önerileri,
// komutlar, ayar bölümleri ve !bang ipucu.
// Ekranın ortasında yüzen kart (Palette.svelte tasarımı). Rigel.palette.open/close/toggle.
import { splitBang, suggestBangs, parseBang } from "../search/bangs.mjs";
import { calculate } from "../search/calc.mjs";
import { convertUnits } from "../search/units.mjs";
import { fold, rank } from "../search/fuzzy.mjs";
import { ICONS, el, icon, favicon, hostOf, toast } from "../commands/ui.mjs";
import { allBangs, bangSettings, resolveTyped, searchEngine, refreshEngine } from "./settings.mjs";
import { SETTINGS_SECTIONS } from "./sections.mjs";

ICONS.calc ??= '<rect x="5.5" y="3.5" width="13" height="17" rx="2.5"/><path d="M9 7.5h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>';
ICONS.ruler ??= '<rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7.5 8v3M12 8v4M16.5 8v3"/>';

const GROUPS = {
  go: "", calc: "", bang: "ARAMA KISAYOLLARI", tab: "SEKMELER", mark: "YER İMLERİ", hist: "GEÇMİŞ", closed: "KAPATILANLAR",
  recent: "SON KULLANILAN", cmd: "KOMUTLAR", set: "AYARLAR",
};
const TWO_LINE = new Set(["calc", "tab", "mark", "hist", "closed"]);
const windowOf = (tab) => tab.documentGlobal ?? tab.ownerGlobal;
const CLOSED_TOPIC = "sessionstore-closed-objects-changed";
const RECENT_PREF = "rigel.palette.recent";
const RECENT_SHOWN = 4;
const NOT_RECENT = new Set(["quit", "restart"]);
// Adres çubuğuna tıklayınca mevcut adres yazılmaz: yeni sekme/giriş sayfaları.
const NO_PREFILL = /^(about:(newtab|home|blank|privatebrowsing)\b|chrome:\/\/rigel\/content\/(newtab|welcome)\/)/;
/** İkinci satırda gösterilecek kısa adres: şema ve www. atılır, sondaki "/" düşer (geçmiş/yer imi). */
const shortUrl = (url) => {
  const s = String(url ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return s.length > 90 ? s.slice(0, 90) + "…" : s;
};
/** Sekme için ikinci satır: alan adı, web dışı sayfalarda şemalı kısa ad. */
const tabHost = (url) => hostOf(url) || (/^chrome:\/\/rigel\//.test(url) ? "Rigel" : shortUrl(url)) || "sekme";
const bangSite = (bang) => {
  try {
    const u = new URL(bang.url.replaceAll("%s", ""));
    return `${u.protocol}//${u.host}/`;
  } catch { return ""; }
};

export function createPalette(win, registry) {
  const doc = win.document;
  const { gBrowser } = win;
  let root = null, input, list, inner, foot, hintSig = "";
  let opts = {};
  let items = [];
  let selKey = null;
  let sugg = { query: null, rows: [] };
  let suggTimer = 0;
  let prevFocus = null;
  let closedCache = null; // açıkken tutulur, kapanınca bırakılır
  let watching = false;
  let refreshTimer = 0;
  let justClosed = false; // Alt+Enter ile sekme kapatıldıktan sonra tuş başka tür satırı çalıştırmasın
  const tabIds = new WeakMap();
  let lastTabId = 0;
  const isPrivate = (w) => !!win.PrivateBrowsingUtils?.isWindowPrivate(w);
  let prefill = ""; // adres tıklamasıyla yazılan adres: kullanıcı dokunana (yazana/gezene) kadar sorgu sayılmaz
  let navigated = false;

  refreshEngine();
  const engineObs = () => refreshEngine();
  Services.obs.addObserver(engineObs, "browser-search-engine-modified");
  win.addEventListener("unload", () => {
    Services.obs.removeObserver(engineObs, "browser-search-engine-modified");
    watch(false);
  }, { once: true });

  function build() {
    input = el(doc, "input", {
      type: "text", spellcheck: "false", autocomplete: "off", placeholder: "Ara, adres yaz ya da komut seç…",
      role: "combobox", "aria-label": "Ara, adres yaz ya da komut seç", "aria-autocomplete": "list", "aria-haspopup": "listbox",
      "aria-controls": "rgl-pal-listbox", "aria-describedby": "rgl-pal-hints",
      oninput: () => { selKey = null; prefill = ""; justClosed = false; update(); list.scrollTop = 0; }, onkeydown: onKey,
    });
    inner = el(doc, "div", { class: "rgl-pal-inner", id: "rgl-pal-listbox", role: "listbox", "aria-label": "Sonuçlar" });
    list = el(doc, "div", { class: "rgl-pal-list" }, inner);
    foot = el(doc, "div", { class: "rgl-pal-foot", id: "rgl-pal-hints" });
    const card = el(doc, "div", { class: "rgl-pal-card", role: "dialog", "aria-modal": "true", "aria-label": "Palet" },
      el(doc, "div", { class: "rgl-pal-in" }, icon(doc, "search", 17), input, el(doc, "kbd", { text: "Esc", title: "Kapat" })),
      list, foot);
    root = el(doc, "div", { id: "rigel-palette", hidden: true }, card);
    root.addEventListener("mousedown", (e) => { if (e.target === root) { e.preventDefault(); close(); } });
    doc.documentElement.append(root);
  }

  const isOpen = () => !!root && !root.hidden;

  // Palet açıkken sekme değişikliklerini izler; liste seçimi koruyarak tazelenir.
  const TAB_EVENTS = ["TabOpen", "TabClose", "TabPinned", "TabUnpinned"];
  function scheduleRefresh() {
    win.clearTimeout(refreshTimer);
    refreshTimer = win.setTimeout(() => { if (isOpen()) update({ keepSuggest: true }); }, 0);
  }
  const closedObs = () => { closedCache = null; scheduleRefresh(); };
  function watch(on) {
    if (on === watching) return;
    watching = on;
    for (const ev of TAB_EVENTS) gBrowser.tabContainer[on ? "addEventListener" : "removeEventListener"](ev, scheduleRefresh);
    if (on) Services.obs.addObserver(closedObs, CLOSED_TOPIC);
    else {
      Services.obs.removeObserver(closedObs, CLOSED_TOPIC);
      win.clearTimeout(refreshTimer);
    }
  }

  function open(o = {}) {
    if (!root) build();
    opts = { mode: "all", newTab: false, ...o };
    if (!isOpen()) prevFocus = doc.activeElement;
    root.hidden = false;
    root.setAttribute("mode", opts.mode);
    win.Rigel?.drawers?.close?.();
    prefill = "";
    navigated = false;
    input.value = o.query ?? "";
    if (opts.fromAddress && !o.query && opts.mode === "all") {
      const spec = gBrowser.selectedBrowser?.currentURI?.spec ?? "";
      if (spec && !NO_PREFILL.test(spec)) input.value = prefill = spec;
    }
    input.placeholder = opts.mode === "tabs" ? "Sekmelerde ara…" : opts.mode === "commands" ? "Komut ara…" : "Ara, adres yaz ya da komut seç…";
    selKey = null;
    justClosed = false;
    closedCache = null;
    watch(true);
    update();
    list.scrollTop = 0;
    input.focus();
    input.select();
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    root.hidden = true;
    input.setAttribute("aria-expanded", "false");
    watch(false);
    closedCache = null;
    win.clearTimeout(suggTimer);
    if (restoreFocus) {
      if (prevFocus?.isConnected && prevFocus !== doc.body && prevFocus.localName !== "browser") prevFocus.focus?.();
      else gBrowser.selectedBrowser.focus();
    }
    prevFocus = null;
  }

  const toggle = (o) => (isOpen() ? close() : open(o));

  // --- öğeler -------------------------------------------------------------------------------------
  function navigate(url, newTab) {
    close({ restoreFocus: false });
    win.openTrustedLinkIn(url, newTab ? "tab" : "current");
  }

  function switchTo(tab) {
    close({ restoreFocus: false });
    const w = windowOf(tab);
    if (w !== win) w.focus();
    w.gBrowser.selectedTab = tab;
  }

  function closeTab(tab) {
    const w = windowOf(tab);
    if (tab.pinned) return toast(win, "Sabit sekme kapatılmadı, önce Alt P ile çöz", { error: true });
    if (w.gBrowser.tabs.filter((t) => !t.closing).length < 2) return toast(win, "Penceredeki son sekme kapatılmadı", { error: true });
    justClosed = true;
    w.gBrowser.removeTab(tab, { animate: true });
    scheduleRefresh();
    input.focus();
  }

  function togglePin(tab) {
    const b = windowOf(tab).gBrowser;
    if (tab.pinned) b.unpinTab(tab);
    else b.pinTab(tab);
    scheduleRefresh();
    input.focus();
  }

  function copyResult(text) {
    close();
    Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
    toast(win, `Kopyalandı: ${text}`, { error: false });
  }

  // Son kapatılanlar, yeniden eskiye. Yalnız gereken alanlar tutulur (oturum verisi büyük olabilir).
  function closedTabs() {
    if (closedCache) return closedCache;
    const SS = win.SessionStore;
    let rows = [];
    try {
      rows = SS.getClosedTabData({ sourceWindow: win });
      if (!isPrivate(win)) rows = rows.concat(SS.getClosedTabDataFromClosedWindows());
    } catch (e) {
      win.console.warn("[rigel] kapatılan sekmeler okunamadı", e);
    }
    const urls = new Set();
    closedCache = rows
      .map((r) => {
        const entries = r.state?.entries ?? [];
        const url = entries[Math.min(Math.max((r.state?.index || entries.length) - 1, 0), entries.length - 1)]?.url ?? "";
        return { id: r.closedId, source: r.sourceClosedId, title: r.title || hostOf(url) || url, url, at: r.closedAt ?? 0,
          image: /^data:/.test(r.image ?? "") ? r.image : null };
      })
      .filter((r) => r.url && !NO_PREFILL.test(r.url))
      .sort((a, b) => b.at - a.at)
      .filter((r) => !urls.has(r.url) && urls.add(r.url));
    return closedCache;
  }

  function reopen(c) {
    close({ restoreFocus: false });
    try {
      const SS = win.SessionStore;
      const tab = c.source === undefined ? SS.undoCloseById(c.id, isPrivate(win), win)
        : SS.undoClosedTabFromClosedWindow({ sourceClosedId: c.source }, c.id, win);
      if (!tab) throw new Error("kayıt yok");
    } catch (e) {
      win.console.warn("[rigel] sekme geri açılamadı", e);
      toast(win, "Sekme geri açılamadı", { error: true });
    }
  }

  function recentIds() {
    try {
      const v = JSON.parse(Services.prefs.getStringPref(RECENT_PREF, "[]"));
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  }
  function remember(id) {
    if (isPrivate(win) || NOT_RECENT.has(id)) return;
    const ids = [id, ...recentIds().filter((x) => x !== id)].slice(0, RECENT_SHOWN * 2);
    Services.prefs.setStringPref(RECENT_PREF, JSON.stringify(ids));
  }

  function completeBang(alias) {
    input.value = input.value.replace(/\S*$/, `!${alias} `);
    selKey = null;
    update();
    input.focus();
  }

  function compute() {
    const raw = prefill && input.value === prefill ? "" : input.value.trim();
    let mode = opts.mode;
    let qRaw = raw;
    if (mode === "all" && raw.startsWith(">")) {
      mode = "commands";
      qRaw = raw.slice(1).trim();
    }
    const out = [];
    const bangs = mode === "all" ? allBangs() : [];
    const hit = mode === "all" && bangs.length ? parseBang(raw, bangSettings().customBangs) : null;

    // Yazılmakta olan sözcük "!" ile başlıyorsa bang öner (seçilince tamamlanır).
    const typing = raw ? /(?:^|\s)!(\S*)$/.exec(input.value)?.[1] : undefined;
    const suggested = [];
    if (bangs.length && typing !== undefined) {
      for (const { bang, alias } of suggestBangs(typing, bangs)) {
        suggested.push({
          key: `g-${bang.custom ? "c" : "b"}-${bang.trigger}`, group: "bang", title: `!${alias}  ${bang.name}`,
          sub: hostOf(bangSite(bang)), fav: { url: bangSite(bang) }, bang, run: () => completeBang(alias), keep: true,
        });
      }
    }
    if (!hit) out.push(...suggested);

    if (mode === "all" && raw) {
      const r = resolveTyped(raw);
      // Hesap ve birim: adres ya da bang değilse. Belirsizse (24/7) aramanın altında kalır.
      const unit = r?.type === "search" ? convertUnits(raw) : null;
      const ans = unit ?? (r?.type === "search" ? calculate(raw) : null);
      const ansRow = ans && {
        key: "calc", group: "calc", title: ans.text, sub: ans.expr + (ans.note ? ` · ${ans.note}` : ""), icon: unit ? "ruler" : "calc",
        act: "kopyala", run: () => copyResult(ans.plain),
      };
      if (ansRow && !ans.weak) out.push(ansRow);
      if (r) {
        const go = (o = {}) => navigate(resolveTyped(raw, o)?.url ?? r.url, o.newTab);
        if (r.type === "bang") {
          out.push({ key: "go", group: "go", title: r.query || r.bang.name, sub: r.query ? `${r.bang.name} ile ara` : "siteyi aç",
            fav: { url: bangSite(r.bang) }, run: go, nav: true });
        } else if (r.type === "url") {
          out.push({ key: "go", group: "go", title: raw, sub: "adrese git", icon: "arrow", run: go, nav: true });
        } else {
          const eng = searchEngine();
          out.push({ key: "go", group: "go", title: raw, sub: `${eng.name} ile ara`, img: eng.icon, icon: "search", act: "ara", run: go, nav: true });
        }
      }
      if (ansRow && ans.weak) out.push(ansRow);
    }
    if (hit) out.push(...suggested.filter((s) => s.bang.trigger !== hit.bang.trigger));

    // Açık sekmeler (önce bu pencere, sonra diğerleri). Gizli pencerelerin sekmeleri yalnız gizli pencerede görünür.
    const seen = new Set();
    const openUrls = new Set();
    if (mode === "all" || mode === "tabs") {
      const wins = [win, ...Services.wm.getEnumerator("navigator:browser")]
        .filter((w, i, a) => a.indexOf(w) === i && !w.closed && isPrivate(w) === isPrivate(win));
      const all = [];
      for (const w of wins) {
        for (const t of w.gBrowser?.visibleTabs ?? []) {
          const url = t.linkedBrowser?.currentURI?.spec ?? "";
          openUrls.add(url);
          if (!qRaw && mode === "all" && t === gBrowser.selectedTab) continue;
          all.push({ t, w, url, label: t.label || url });
        }
      }
      const hits = rank(qRaw, all, (x) => [x.label, x.url]);
      const hidden = new Set(hits.splice(mode === "tabs" ? 200 : 8).map((x) => x.url));
      for (const u of openUrls) if (!hidden.has(u)) seen.add(u);
      for (const { t, w, url, label } of hits) {
        if (!tabIds.has(t)) tabIds.set(t, ++lastTabId);
        out.push({
          key: `t-${w === win ? "" : "w"}${tabIds.get(t)}`, group: "tab", title: label, tab: t,
          sub: tabHost(url) + (t.pinned ? " · sabit" : "") + (t.hasAttribute("pending") ? " · uyuyor" : ""), tip: url,
          fav: { url, image: t.getAttribute("image") }, act: "geç", run: () => switchTo(t),
        });
      }
    }

    // Yer imi ve geçmiş önerileri (eski sorguya aitse gösterme).
    if (mode === "all" && sugg.query === raw && raw) {
      let b = 0, h = 0;
      for (const row of sugg.rows) {
        if (seen.has(row.url)) continue;
        seen.add(row.url);
        if (row.bm ? b++ >= 4 : h++ >= 6) continue;
        out.push({
          key: `${row.bm ? "b" : "h"}-${row.url}`, group: row.bm ? "mark" : "hist", title: row.title || hostOf(row.url) || row.url,
          sub: shortUrl(row.url), tip: row.url, fav: { url: row.url }, run: (o = {}) => navigate(row.url, o.newTab), nav: true,
        });
      }
    }

    if (mode === "all") {
      const pool = closedTabs().filter((c) => !openUrls.has(c.url));
      for (const c of rank(qRaw, pool, (x) => [x.title, x.url]).slice(0, 3)) {
        out.push({
          key: `x-${c.source ?? ""}-${c.id}`, group: "closed", title: c.title, sub: tabHost(c.url), tip: c.url,
          fav: { url: c.url, image: c.image }, act: "geri aç", run: () => reopen(c),
        });
      }
    }

    // Komutlar ve ayar bölümleri. Boş sorguda önce son kullanılanlar.
    if (mode === "all" || mode === "commands") {
      const cmds = registry.list().filter((c) => c.id !== "palette");
      const recent = qRaw ? [] : recentIds().map((id) => cmds.find((c) => c.id === id)).filter(Boolean).slice(0, RECENT_SHOWN);
      const rest = rank(qRaw, cmds.filter((c) => !recent.includes(c)), (c) => [c.label, c.sub]);
      if (qRaw && mode === "all") rest.splice(6);
      for (const c of [...recent, ...rest]) {
        out.push({
          key: `c-${c.id}`, group: recent.includes(c) ? "recent" : "cmd", title: c.label, kbd: c.keys[0], sub: c.sub, icon: c.icon || "bolt",
          act: "çalıştır", run: () => { remember(c.id); close(); c.run({ source: "palette" }); },
        });
      }
      if (win.Rigel?.settings?.open && (qRaw || mode === "commands")) {
        const found = rank(qRaw, SETTINGS_SECTIONS, (x) => [`Ayarlar: ${x.title}`, x.sub]);
        if (mode === "all") found.splice(4);
        for (const x of found) {
          out.push({
            key: `s-${x.id}`, group: "set", title: `Ayarlar: ${x.title}`, sub: x.sub, icon: "gear",
            run: () => { close({ restoreFocus: false }); win.Rigel.settings.open(x.id); },
          });
        }
      }
    }
    return out;
  }

  function requestSuggestions() {
    const raw = input.value.trim();
    win.clearTimeout(suggTimer);
    if (opts.mode !== "all" || !raw || (prefill && input.value === prefill) || raw.startsWith(">") || splitBang(raw)) return;
    if (sugg.query === raw) return;
    suggTimer = win.setTimeout(async () => {
      const rows = await queryPlaces(raw).catch((e) => (dump(`[rigel] öneriler: ${e}\n`), []));
      if (!isOpen() || input.value.trim() !== raw) return;
      sugg = { query: raw, rows };
      update({ keepSuggest: true });
    }, 60);
  }

  function update({ keepSuggest = false } = {}) {
    const at = items.findIndex((i) => i.key === selKey);
    const group = items[at]?.group;
    items = compute();
    root.toggleAttribute("data-idle", !(prefill && input.value === prefill ? "" : input.value.trim()));
    if (!items.some((i) => i.key === selKey)) {
      // Seçili satır gittiyse (sekme kapandı) aynı gruptaki komşusuna geç.
      const near = at < 0 ? null : [items[at], items[at - 1]].find((i) => i?.group === group);
      selKey = (near ?? items[0])?.key ?? null;
    }
    render();
    if (!keepSuggest) requestSuggestions();
  }

  function render() {
    const frag = doc.createDocumentFragment();
    items.forEach((it, i) => {
      if (GROUPS[it.group] && (i === 0 || items[i - 1].group !== it.group)) {
        frag.append(el(doc, "div", { class: "rgl-pal-grp", role: "presentation", text: GROUPS[it.group] }));
      }
      let ico;
      if (it.fav) ico = favicon(doc, it.fav, 18);
      else if (it.img) ico = el(doc, "img", { src: it.img, width: 18, height: 18, alt: "" });
      else ico = icon(doc, it.icon || "bolt", 16);
      const two = !!it.sub && !it.kbd && TWO_LINE.has(it.group);
      const row = el(doc, "div", {
        class: "rgl-pal-row" + (two ? " two" : "") + (it.group === "calc" ? " calc" : "") + (it.key === selKey ? " sel" : ""),
        id: `rgl-pal-o${i}`, role: "option", "aria-selected": String(it.key === selKey), "aria-label": [it.title, it.sub, it.kbd].filter(Boolean).join(", "),
        "data-key": it.key, title: it.tip,
        onmousemove: () => select(it.key), onclick: (e) => activate(it, { newTab: e.shiftKey }),
        onauxclick: (e) => {
          if (e.button !== 1) return;
          if (it.tab) closeTab(it.tab);
          else if (it.nav) activate(it, { newTab: true });
        },
      },
      el(doc, "span", { class: "ico" }, ico),
      el(doc, "span", { class: "t", text: it.title }),
      it.kbd ? el(doc, "kbd", { text: it.kbd }) : it.sub ? el(doc, "span", { class: "sub", text: it.sub }) : null);
      frag.append(row);
    });
    if (!items.length) frag.append(el(doc, "div", { class: "rgl-pal-empty", role: "option", "aria-disabled": "true", text: "Sonuç yok" }));
    inner.replaceChildren(frag);
    input.setAttribute("aria-expanded", String(items.length > 0));
    syncActive();
    scrollSel();
  }

  /** Etkin seçeneği ekran okuyucuya bildirir ve alttaki ipuçlarını seçili satıra göre yazar. */
  function syncActive() {
    const i = items.findIndex((x) => x.key === selKey);
    if (i < 0) input.removeAttribute("aria-activedescendant");
    else input.setAttribute("aria-activedescendant", `rgl-pal-o${i}`);
    const it = items[i];
    const hints = [[["↑", "↓"], "gez"]];
    if (it?.bang) hints.push([["↵", "Tab"], "tamamla"]);
    else if (it) hints.push([["↵"], it.act ?? "aç"]);
    if (it?.tab) {
      if (!it.tab.pinned) hints.push([["Alt ↵"], "kapat"]);
      hints.push([["Alt P"], it.tab.pinned ? "sabitlemeyi kaldır" : "sabitle"]);
    } else if (it?.nav) {
      hints.push([["⇧ ↵"], opts.newTab ? "bu sekmede" : "yeni sekmede"]);
      if (it.key === "go" && ctrlEnterable(input.value.trim())) hints.push([["Ctrl ↵"], ".com"]);
    }
    const sig = JSON.stringify(hints);
    if (sig === hintSig) return;
    hintSig = sig;
    foot.replaceChildren(...hints.map(([keys, text]) => el(doc, "span", {}, ...keys.map((t) => el(doc, "kbd", { text: t })), text)));
  }

  function select(key) {
    if (key === selKey) return;
    selKey = key;
    justClosed = false;
    for (const r of inner.querySelectorAll(".rgl-pal-row")) {
      const on = r.dataset.key === key;
      r.classList.toggle("sel", on);
      r.setAttribute("aria-selected", String(on));
    }
    syncActive();
  }
  function scrollSel() {
    inner.querySelector(".rgl-pal-row.sel")?.scrollIntoView({ block: "nearest" });
  }
  function move(d) {
    if (!items.length) return;
    navigated = true;
    const i = items.findIndex((x) => x.key === selKey);
    select(items[(i + d + items.length) % items.length].key);
    scrollSel();
  }

  function activate(it, { newTab = false, ctrl = false } = {}) {
    if (!it) return;
    const nt = newTab !== opts.newTab; // newTab ile açıldıysa Shift tersine çevirir
    it.run({ newTab: it.nav ? nt : newTab, ctrl });
  }

  const ctrlEnterable = (raw) => !!raw && opts.mode === "all" && !/[\s./:]/.test(raw);

  // Alt+Enter: sekmeyi kapat (adres satırında yeni sekmede aç). Alt+P: sabitle/çöz. Palet açık kalır.
  function onAltKey(e) {
    const pin = e.key.toLowerCase() === "p";
    if (!pin && e.key !== "Enter") return false;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return true;
    const it = items.find((x) => x.key === selKey);
    if (it?.tab) (pin ? togglePin : closeTab)(it.tab);
    else if (!pin && it?.nav && !justClosed) it.run({ newTab: true });
    return true;
  }

  function onKey(e) {
    if (e.isComposing) return;
    if (e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && onAltKey(e)) return;
    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey && !items.find((x) => x.key === selKey)?.bang)) {
      e.preventDefault(); move(1);
    } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault(); move(-1);
    } else if (e.key === "Tab") {
      e.preventDefault(); items.find((x) => x.key === selKey)?.run();
    } else if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation(); close();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (prefill && input.value === prefill && !navigated) return close(); // adrese dokunulmadı: Enter yalnız kapatır
      const raw = input.value.trim();
      if (e.ctrlKey && ctrlEnterable(raw)) {
        const r = resolveTyped(raw, { ctrl: true });
        if (r) navigate(r.url, e.shiftKey || opts.newTab);
        return;
      }
      const it = items.find((x) => x.key === selKey);
      if (it) activate(it, { newTab: e.shiftKey });
      else if (raw && opts.mode === "all") {
        const r = resolveTyped(raw);
        if (r) navigate(r.url, e.shiftKey !== opts.newTab);
      }
    } else if (e.key === "PageDown") { e.preventDefault(); move(8); }
    else if (e.key === "PageUp") { e.preventDefault(); move(-8); }
  }

  // Places: yer imleri önce, sonra sıklığa göre geçmiş. Tek SQL, salt okunur bağlantı.
  async function queryPlaces(raw) {
    const db = await win.PlacesUtils.promiseDBConnection();
    const like = "%" + raw.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const rows = await db.executeCached(
      `SELECT h.url AS url, COALESCE(MAX(b.title), h.title) AS title, COUNT(b.id) > 0 AS bm
         FROM moz_places h LEFT JOIN moz_bookmarks b ON b.fk = h.id AND b.type = 1
        WHERE h.hidden = 0 AND substr(h.url, 1, 6) <> 'place:'
          AND (h.url LIKE :q ESCAPE '\\' OR h.title LIKE :q ESCAPE '\\' OR b.title LIKE :q ESCAPE '\\')
          AND (b.id NOT NULL OR h.last_visit_date NOT NULL)
        GROUP BY h.id
        ORDER BY bm DESC, h.frecency DESC
        LIMIT 16`, { q: like });
    const read = (r) => ({ url: r.getResultByName("url"), title: r.getResultByName("title"), bm: !!r.getResultByName("bm") });
    const found = rows.map(read);
    // Az sonuçta Türkçe harf duyarsız ikinci arama ("sisli" → "Şişli"), en sık gidilen adreslerle sınırlı.
    const folded = fold(raw);
    if (found.length >= 6 || folded.length < 3 || !/[cgiosu]/.test(folded)) return found;
    const plain = (col) => [..."çcğgıiöoşsüu"].reduce((sql, ch, i, a) => (i % 2 ? sql : `replace(${sql}, '${ch}', '${a[i + 1]}')`), `lower(${col})`);
    const more = await db.executeCached(
      `SELECT h.url AS url, COALESCE(MAX(b.title), h.title) AS title, COUNT(b.id) > 0 AS bm
         FROM (SELECT id, url, title, frecency FROM moz_places
                WHERE hidden = 0 AND substr(url, 1, 6) <> 'place:' ORDER BY frecency DESC LIMIT 5000) h
         LEFT JOIN moz_bookmarks b ON b.fk = h.id AND b.type = 1
        WHERE ${plain("h.title")} LIKE :q ESCAPE '\\' OR ${plain("b.title")} LIKE :q ESCAPE '\\'
        GROUP BY h.id
        ORDER BY bm DESC, h.frecency DESC
        LIMIT 16`, { q: "%" + folded.replace(/[\\%_]/g, (c) => "\\" + c) + "%" });
    const have = new Set(found.map((r) => r.url));
    return [...found, ...more.map(read).filter((r) => !have.has(r.url))].sort((a, b) => b.bm - a.bm);
  }

  return { open, close, toggle, isOpen, get items() { return items.map(({ key, group, title, sub }) => ({ key, group, title, sub })); }, toast: (t) => toast(win, t) };
}

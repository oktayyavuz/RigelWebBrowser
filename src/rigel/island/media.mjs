// Şimdi çalıyor: tüm sekmelerin MediaController'ları izlenir (Firefox'un medya denetimi: Medya Oturumu API'si dahil).
// Adanın sağında küçük bir bölüm çıkar; birden çok medya varsa sayaç "Medya" listesini açar.
// Çalan sekme seçiliyse ada çalınmaz: yalnız üstüne gelince satır içi denetimler görünür.

import { createPopover, el, icon } from "./util.mjs";
import { favicon, tabLabel, tabUri, uriParts } from "../shell/common.mjs";
import { shownHost } from "../shell/urlsimple.mjs";

const EVENTS = ["activated", "deactivated", "playbackstatechange", "metadatachange", "supportedkeyschange", "audiblechange"];

export function createMedia(win, d, { island }) {
  const doc = win.document;
  const { gBrowser } = win;
  const entries = new Map(); // sekme -> { mc, handler, at }
  const subs = new Set();
  let raf = 0;

  const changed = () => {
    if (raf) return;
    raf = win.requestAnimationFrame(() => {
      raf = 0;
      for (const fn of subs) fn();
    });
  };
  d.add(() => win.cancelAnimationFrame(raf));

  // --- İzleme ---------------------------------------------------------------------------------
  function controllerOf(tab) {
    try {
      if (!tab.linkedPanel || tab.closing) return null;
      return tab.linkedBrowser?.browsingContext?.mediaController ?? null;
    } catch {
      return null;
    }
  }
  function detach(tab) {
    const e = entries.get(tab);
    if (!e) return;
    for (const t of EVENTS) {
      try { e.mc.removeEventListener(t, e.handler); } catch {}
    }
    entries.delete(tab);
  }
  function sync(tab) {
    const mc = controllerOf(tab);
    const cur = entries.get(tab);
    if (cur && cur.mc === mc) return;
    if (cur) detach(tab);
    if (!mc) return;
    const e = { mc, at: 0, handler: null };
    e.handler = () => {
      try { if (mc.isPlaying) e.at = Date.now(); } catch {}
      changed();
    };
    for (const t of EVENTS) mc.addEventListener(t, e.handler);
    try { if (mc.isPlaying) e.at = Date.now(); } catch {}
    entries.set(tab, e);
  }
  const rescan = () => {
    for (const tab of gBrowser.tabs) sync(tab);
    for (const tab of [...entries.keys()]) if (!tab.isConnected || tab.closing) detach(tab);
    changed();
  };
  for (const ev of ["TabOpen", "TabClose", "TabSelect", "TabAttrModified", "TabBrowserInserted", "TabBrowserDiscarded"]) {
    d.on(gBrowser.tabContainer, ev, rescan);
  }
  const prog = { onLocationChange: () => rescan() };
  gBrowser.addTabsProgressListener(prog);
  d.add(() => gBrowser.removeTabsProgressListener(prog));
  d.add(() => { for (const t of [...entries.keys()]) detach(t); });
  rescan();

  // --- Sorgular -------------------------------------------------------------------------------
  const isActive = e => {
    try { return e.mc.isActive; } catch { return false; }
  };
  const playing = tab => {
    try { return !!entries.get(tab)?.mc.isPlaying; } catch { return false; }
  };
  /** Medyası olan sekmeler: çalanlar önce, sonra son çalan. */
  function list() {
    const out = [];
    for (const [tab, e] of entries) {
      if (!tab.isConnected || tab.closing || !isActive(e)) continue;
      out.push(tab);
    }
    out.sort((a, b) => (playing(b) - playing(a)) || (entries.get(b).at - entries.get(a).at));
    return out;
  }
  function info(tab) {
    const mc = entries.get(tab)?.mc;
    let meta = null;
    try { meta = mc?.getMetadata?.() ?? null; } catch {}
    let keys = [];
    try { keys = Array.from(mc?.supportedKeys ?? []); } catch {}
    const label = tabLabel(tab);
    return {
      tab,
      title: (meta?.title || "").trim() || label,
      artist: (meta?.artist || "").trim(),
      playing: playing(tab),
      muted: tab.hasAttribute("muted"),
      next: keys.includes("nexttrack"),
      prev: keys.includes("previoustrack"),
      host: shownHost(tabUri(tab), uriParts(tabUri(tab)).host),
    };
  }
  const toggle = tab => {
    const mc = entries.get(tab)?.mc;
    if (!mc) return;
    if (!playing(tab)) return mc.play();
    // Firefox 158: duraklatma bir "odak kaybı nedeni" ister; geçici olan oynat ile sürer.
    try {
      mc.pause("system-transient");
    } catch {
      try { mc.pause(); } catch (e) { win.console.error("[rigel] medya duraklatılamadı", e); }
    }
  };
  const next = tab => entries.get(tab)?.mc.nextTrack?.();
  const prev = tab => entries.get(tab)?.mc.prevTrack?.();
  const goto = tab => { gBrowser.selectedTab = tab; };

  // --- Parçalar -------------------------------------------------------------------------------
  const btn = (cls, ico, title, fn, size = 14) =>
    el(doc, "button", {
      class: `rigel-mb ${cls}`, title, "aria-label": title,
      // Adanın kendi tıklaması (palet) tetiklenmesin.
      onmousedown: e => e.stopPropagation(),
      onclick: e => { e.stopPropagation(); e.preventDefault(); fn(e); },
    }, icon(doc, ico, size));
  const eq = on => el(doc, "span", { class: "eq" + (on ? " on" : ""), "aria-hidden": "true" }, el(doc, "i"), el(doc, "i"), el(doc, "i"));

  // --- Adadaki bölüm --------------------------------------------------------------------------
  const seg = el(doc, "div", { class: "rigel-np", hidden: true });
  let segSig = "";
  let segTab = null;
  let popBtn = null;

  const pop = createPopover(win, d, { cls: "rigel-mp" });

  function renderSeg() {
    const all = list();
    const sel = gBrowser.selectedTab;
    const others = all.filter(t => t !== sel);
    let target = null;
    let mode = "";
    if (others.length) {
      target = others[0];
      mode = "other";
    } else if (all.includes(sel)) {
      target = sel;
      mode = "self";
    }
    if (!target) {
      segSig = "";
      segTab = null;
      seg.hidden = true;
      seg.replaceChildren();
      island.removeAttribute("data-media");
      return;
    }
    const i = info(target);
    const count = all.length;
    const sig = [mode, i.title, i.playing, i.muted, i.next, count, target.getAttribute("image"), uriParts(tabUri(target)).host].join("|");
    segTab = target;
    seg.hidden = false;
    seg.dataset.mode = mode;
    seg.classList.toggle("playing", i.playing);
    island.setAttribute("data-media", mode);
    if (sig === segSig) return;
    segSig = sig;
    const kids = [];
    if (mode === "other") {
      kids.push(el(doc, "button", {
        class: "np-main", title: `${i.title}\n${i.host}\nSekmeye git`, "aria-label": `Medya sekmesine git: ${i.title}`,
        onmousedown: e => e.stopPropagation(),
        onclick: e => { e.stopPropagation(); goto(target); },
      }, favicon(doc, target, 14, true), eq(i.playing), el(doc, "span", { class: "np-title", text: i.title })));
    }
    kids.push(btn("np-play", i.playing ? "pause" : "play", i.playing ? "Duraklat" : "Oynat", () => toggle(target)));
    if (i.next) kids.push(btn("np-next", "next", "Sonraki", () => next(target)));
    kids.push(btn("np-mute" + (i.muted ? " on" : ""), i.muted ? "volumeOff" : "volume", i.muted ? "Sesi aç" : "Sessize al", () => target.toggleMuteAudio()));
    if (count > 1) {
      popBtn = el(doc, "button", {
        class: "np-count", title: "Medya merkezi: tüm çalan sekmeler", "aria-label": `Medya merkezi, ${count} sekme`,
        onmousedown: e => e.stopPropagation(),
        onclick: e => { e.stopPropagation(); toggleMenu(); },
      }, icon(doc, "media", 12), el(doc, "span", { text: String(count) }));
      kids.push(popBtn);
    } else {
      popBtn = null;
    }
    seg.replaceChildren(...kids);
  }

  // --- "Medya" listesi ------------------------------------------------------------------------
  let popSig = "";
  function renderPop() {
    const node = pop.node;
    if (!node) return;
    const rows = list().map(info);
    const sig = rows.map(r => [r.title, r.artist, r.playing, r.muted, r.next, r.prev].join("~")).join("|");
    if (sig === popSig && node.firstChild) return;
    popSig = sig;
    const hadFocus = node.contains(doc.activeElement);
    const kids = [el(doc, "div", { class: "mp-head" }, icon(doc, "media", 14), el(doc, "span", { text: "Medya" }),
      el(doc, "span", { class: "mp-n", text: String(rows.length) }))];
    if (!rows.length) kids.push(el(doc, "div", { class: "mp-empty", text: "Şu an çalan ya da duraklatılmış medya yok." }));
    for (const r of rows) {
      const row = el(doc, "div", { class: "mp-row" + (r.playing ? " playing" : "") + (r.tab.selected ? " cur" : ""), role: "group" });
      const main = el(doc, "button", {
        class: "mp-main", title: "Sekmeye git",
        onclick: () => { goto(r.tab); pop.close(); },
      }, favicon(doc, r.tab, 18, true),
      el(doc, "span", { class: "mp-text" },
        el(doc, "span", { class: "mp-title", text: r.title }),
        el(doc, "span", { class: "mp-sub", text: [r.artist, r.host].filter(Boolean).join(" · ") })));
      const ctl = el(doc, "span", { class: "mp-ctl" });
      if (r.prev) ctl.append(btn("mp-b", "prev", "Önceki", () => prev(r.tab), 13));
      ctl.append(btn("mp-b mp-pp", r.playing ? "pause" : "play", r.playing ? "Duraklat" : "Oynat", () => toggle(r.tab), 13));
      if (r.next) ctl.append(btn("mp-b", "next", "Sonraki", () => next(r.tab), 13));
      ctl.append(btn("mp-b" + (r.muted ? " on" : ""), r.muted ? "volumeOff" : "volume", r.muted ? "Sesi aç" : "Sessize al", () => r.tab.toggleMuteAudio(), 13));
      row.append(main, ctl);
      kids.push(row);
    }
    node.replaceChildren(...kids);
    if (hadFocus) node.focus({ preventScroll: true });
    pop.place(pop.anchor, { align: "end", width: node.offsetWidth });
  }

  function openMenu(anchor) {
    if (pop.isOpen() || pop.justClosed()) return;
    popSig = "";
    const node = pop.open(anchor);
    renderPop();
    pop.show(anchor, { align: "end" });
    node.focus();
  }
  function toggleMenu() {
    if (pop.isOpen() || pop.justClosed()) return pop.close();
    openMenu(popBtn ?? seg);
  }

  const onChange = () => {
    renderSeg();
    renderPop();
  };
  subs.add(onChange);
  d.add(() => subs.clear());
  onChange();

  return {
    segment: seg,
    list: () => list().map(info),
    count: () => list().length,
    openMenu: () => openMenu(popBtn ?? (seg.hidden ? island : seg)),
    toggleMenu,
    closeMenu: () => pop.close(),
    /** Çalan (yoksa duraklatılmış son) medyayı oynat/duraklat. */
    toggleCurrent() {
      const t = list()[0];
      if (!t) return false;
      toggle(t);
      return true;
    },
    nextCurrent() {
      const t = list().find(x => info(x).next);
      if (!t) return false;
      next(t);
      return true;
    },
    refresh: onChange,
    get target() { return segTab; },
    isMediaTab: tab => list().includes(tab),
    changed,
  };
}

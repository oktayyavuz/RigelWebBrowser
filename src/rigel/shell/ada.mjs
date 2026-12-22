// Ada düzeni: tek üst şerit (48 px). Solda sekmeler yuvarlak ikonlar (sabitlenmişler önde),
// ortada sayfanın kimliğini taşıyan "ada" (tıklayınca palet), sağda araçlar ve pencere düğmeleri.
// Firefox'un yatay sekme şeridi gizli kalır; sekme durumu gBrowser'dan okunur.

import {
  Disposer, adoptNavBarTools, bindTab, clusterTabs, containerOf, dropNodes, el, favicon, groupChip, groupLabelsOn, icon, isNewTabSpec, isPrivate,
  liveTabs, logo, navButtons, openAddress, reducedMotion, tabLabel, tabUri, toggleTabsDrawer, uriParts, watchTabs, windowButtons, doCmd,
} from "./common.mjs";
import { shownHost } from "./urlsimple.mjs";
import { enableTabDnD } from "./tabdnd.mjs";
import { createHoverCard } from "./hovercard.mjs";
import { initIsland } from "../island/island.mjs";

// Şeridin kenarlarındaki soluk geçiş genişliği; seçili sekme bu payın içine girmeyecek biçimde görünür tutulur.
const FADE = 26;
// Bu sayıda ya da daha çok sekmede ada daralıp şeride yer açar.
const CROWDED_AT = 9;

export function init(win) {
  const doc = win.document;
  const { gBrowser } = win;
  const d = new Disposer();
  const priv = isPrivate(win);

  const stars = el(doc, "div", { class: "rigel-stars", role: "tablist" });
  const tail = el(doc, "div", { class: "rigel-tail" });
  const identity = el(doc, "button", {
    class: "rigel-identity", title: "Ara ya da adres yaz (Ctrl+L)",
    onclick: () => openAddress(win),
  });
  const island = el(doc, "div", { class: "rigel-island" }, navButtons(win, d, "rigel-nb"), identity);
  const tools = el(doc, "div", { class: "rigel-tools" });
  const bar = el(doc, "div", { id: "rigel-ada", class: "rigel-bar" },
    el(doc, "div", { class: "rigel-left" }, logo(doc, 20), stars, tail),
    island,
    el(doc, "div", { class: "rigel-right" },
      tools,
      el(doc, "button", { class: "rigel-tool", title: "Sekme paneli (Ctrl+Shift+A)", onclick: e => toggleTabsDrawer(win, e) }, icon(doc, "tab")),
      el(doc, "span", { class: "rigel-sep" }),
      windowButtons(win, d)));

  const toolbox = doc.getElementById("navigator-toolbox");
  toolbox.insertBefore(bar, doc.getElementById("TabsToolbar"));
  d.add(() => dropNodes([bar]));
  adoptNavBarTools(win, d, tools);
  // Akıllı ada: site paneli, şimdi çalıyor, yükleme çizgisi, indirme halkası, hızlı eylemler.
  const smart = initIsland(win, d, { island, identity });

  let hovered = null;
  // Sürükle-bırak ile sıralama, bağlantı bırakma, dışarı sürükleyip yeni pencereye ayırma.
  d.add(enableTabDnD(win, stars, { axis: "x" }));
  d.on(stars, "dragstart", () => {
    hovered = null;
    renderIsland();
  });

  const renderIsland = () => {
    const sel = gBrowser.selectedTab;
    const shown = hovered && !hovered.closing && hovered.parentNode ? hovered : sel;
    island.classList.toggle("preview", shown !== sel);
    const parts = uriParts(tabUri(shown));
    const kids = [];
    if (parts.host) {
      kids.push(favicon(doc, shown, 16),
        el(doc, "span", { class: "title", text: tabLabel(shown) }),
        el(doc, "span", { class: "host", text: shownHost(tabUri(shown), parts.host) }));
    } else {
      kids.push(icon(doc, "search", 14), el(doc, "span", { class: "placeholder", text: "Ara ya da adres yaz" }));
    }
    kids.push(el(doc, "kbd", { text: "Ctrl L" }));
    identity.replaceChildren(...kids);
    smart.update(sel);
  };

  // --- Sekme yıldızları: sekme başına tek düğüm, yerinde güncellenir (yeniden kurulmaz) -----------
  // Ses/yükleme gibi sık değişen öznitelikler düğümü yenilemez: simge yeniden yüklenmez, üzerine gelme ve
  // animasyon durumu bozulmaz. Yeni düğüm girişte büyür, kapanan küçülüp çıkar.
  const stars$ = new WeakMap();
  const chips$ = new Map();
  const addBtn = el(doc, "button", {
    class: "rigel-add", title: "Yeni sekme (Ctrl+T)", onclick: () => doCmd(doc, "cmd_newNavigatorTab"),
  }, icon(doc, "plus", 15));
  // "Tüm sekmeler": şeridin dışında, sağda hep görünür; sayaç sekme sayısını verir. Izgara yoksa çekmece açılır.
  const allCount = el(doc, "span", { class: "rigel-allcount" });
  const allBtn = el(doc, "button", {
    class: "rigel-more rigel-allbtn", title: "Tüm sekmeler (yazarak ara)",
    onclick: e => (win.Rigel?.tabGrid ? win.Rigel.tabGrid.toggle(e) : toggleTabsDrawer(win, e)),
  }, icon(doc, "grid", 14), allCount);
  // Saklanan gruplar varsa şeritte bir "Gruplar" düğmesi durur: kapanan gruplar buradan geri açılır.
  const groupsBtn = el(doc, "button", {
    class: "rigel-more rigel-groupsbtn", onclick: e => win.Rigel?.groups?.savedMenu?.(e),
  }, icon(doc, "folder", 14));
  const groupsCount = el(doc, "span", { class: "rigel-groupsn" });
  groupsBtn.append(groupsCount);
  const pinSep = el(doc, "span", { class: "rigel-pinsep" });
  const left = bar.querySelector(".rigel-left");
  tail.append(addBtn, allBtn, groupsBtn);
  let firstRender = true;
  let schedule = () => {};

  // --- Yatay kaydırma: tekerlek yatay kaydırır, kenarlarda soluk geçiş, seçili sekme hep görünür -------------
  const smooth = () => (reducedMotion(win) ? "auto" : "smooth");
  let wheelTarget = 0;
  let wheelAt = 0;
  d.on(stars, "wheel", e => {
    if (e.ctrlKey || e.metaKey) return;
    const max = stars.scrollWidth - stars.clientWidth;
    if (max <= 1) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? stars.clientWidth * 0.85 : 1;
    const now = Date.now();
    const base = now - wheelAt < 350 ? wheelTarget : stars.scrollLeft;
    wheelTarget = Math.max(0, Math.min(max, Math.round(base + delta * unit)));
    wheelAt = now;
    stars.scrollTo({ left: wheelTarget, behavior: smooth() });
  }, { passive: false });

  let fadeRaf = 0;
  const syncFades = () => {
    fadeRaf = 0;
    const max = stars.scrollWidth - stars.clientWidth;
    const l = stars.scrollLeft > 1;
    const r = max > 1 && stars.scrollLeft < max - 1;
    stars.classList.toggle("fade-l", l);
    stars.classList.toggle("fade-r", r);
    stars.classList.toggle("scrolls", max > 1);
  };
  const queueFades = () => {
    if (!fadeRaf) fadeRaf = win.requestAnimationFrame(syncFades);
  };
  d.on(stars, "scroll", queueFades, { passive: true });
  d.add(() => win.cancelAnimationFrame(fadeRaf));

  // Sürüklerken kenara yaklaşınca şerit kayar.
  let dragScroll = 0;
  d.on(stars, "dragover", e => {
    const r = stars.getBoundingClientRect();
    const dx = e.clientX < r.left + 40 ? -1 : e.clientX > r.right - 40 ? 1 : 0;
    win.clearInterval(dragScroll);
    dragScroll = dx ? win.setInterval(() => { stars.scrollLeft += dx * 14; }, 16) : 0;
  });
  for (const ev of ["dragleave", "drop", "dragend"]) d.on(stars, ev, () => { win.clearInterval(dragScroll); dragScroll = 0; });
  d.add(() => win.clearInterval(dragScroll));

  /** Etkin sekmeyi (daraltılmış grupta grup çipini) kaydırmadan görünür alana alır. offsetLeft dönüşümlerden etkilenmez. */
  const revealSelected = instant => {
    const tab = gBrowser.selectedTab;
    const node = tab?.group?.collapsed ? chips$.get(tab.group)?.chip : stars$.get(tab);
    if (!node || node.parentNode !== stars) return;
    const view = stars.clientWidth;
    const from = node.offsetLeft;
    const to = from + node.offsetWidth;
    const left = stars.scrollLeft;
    let want = left;
    if (from < left + FADE) want = from - FADE;
    else if (to > left + view - FADE) want = to - view + FADE;
    want = Math.max(0, Math.min(stars.scrollWidth - view, Math.round(want)));
    if (want !== Math.round(left)) stars.scrollTo({ left: want, behavior: instant ? "auto" : smooth() });
  };
  let lastSel = null;

  // --- Üstüne gelince önizleme kartı ------------------------------------------------------------------
  const hover = createHoverCard(win, d, {
    anchorBottom: () => bar.getBoundingClientRect().bottom,
    lines: tab => {
      const out = [];
      if (tab.hasAttribute("muted")) out.push("Sessize alındı");
      else if (tab.hasAttribute("soundplaying")) out.push("Ses çalıyor");
      if (tab.pinned) out.push("Sabitlenmiş");
      if (tab.hasAttribute("pending") || tab.hasAttribute("discarded")) out.push("Uyuyor");
      const c = containerOf(win, tab);
      if (c) out.push(c.label);
      return out;
    },
  });
  d.on(stars, "scroll", () => hover.hide(), { passive: true });

  const favKey = tab => {
    const spec = tabUri(tab)?.spec ?? "";
    const priv = /^(about|chrome):/.test(spec) || isNewTabSpec(spec);
    return `${tab.getAttribute("image") || ""}|${priv ? spec : uriParts(tabUri(tab)).host}|${tab.label?.charAt(0) ?? ""}`;
  };
  const tooltip = tab => {
    const label = tabLabel(tab);
    const host = uriParts(tabUri(tab)).host;
    const lines = [label];
    if (host && host !== label) lines.push(shownHost(tabUri(tab), host));
    if (tab.hasAttribute("muted")) lines.push("Sessize alındı · tıkla: sesi aç");
    else if (tab.hasAttribute("soundplaying")) lines.push("Ses çalıyor · tıkla: sessize al");
    if (tab.pinned) lines.push("Sabitlenmiş");
    const c = containerOf(win, tab);
    if (c) lines.push(c.label);
    return lines.join("\n");
  };

  const syncBadge = (star, tab) => {
    const muted = tab.hasAttribute("muted");
    const playing = tab.hasAttribute("soundplaying");
    let badge = star.querySelector(":scope > .rigel-badge");
    if (!muted && !playing) {
      badge?.remove();
      return;
    }
    if (!badge) {
      badge = el(doc, "span", { class: "rigel-badge", role: "button", "aria-label": "Sesi aç/kapat" });
      // Rozet sesi açıp kapatır; sekmeyi seçmez, sürüklemeyi başlatmaz.
      badge.addEventListener("click", e => {
        e.stopPropagation();
        e.preventDefault();
        star.tab?.toggleMuteAudio?.();
      });
      badge.addEventListener("mousedown", e => e.stopPropagation());
      badge.addEventListener("dblclick", e => e.stopPropagation());
      badge.setAttribute("draggable", "false");
      star.append(badge);
    }
    const state = muted ? "muted" : "playing";
    if (badge.dataset.state !== state) {
      badge.dataset.state = state;
      badge.replaceChildren(icon(doc, muted ? "volumeOff" : "volume", 9));
    }
  };

  const updateStar = (star, tab) => {
    star.tab = tab;
    // Yerel ipucu yok: önizleme kartı (hovercard.mjs) aynı bilgiyi verir.
    star.setAttribute("aria-label", tooltip(tab).replace(/\n/g, ", "));
    star.setAttribute("aria-selected", String(tab.selected));
    star.classList.toggle("on", tab.selected);
    star.classList.toggle("loading", tab.hasAttribute("busy"));
    star.classList.toggle("asleep", tab.hasAttribute("pending") || tab.hasAttribute("discarded"));
    star.classList.toggle("pinned", tab.pinned);
    star.classList.toggle("private", priv);
    star.classList.toggle("playing", tab.hasAttribute("soundplaying") && !tab.hasAttribute("muted"));
    star.classList.toggle("muted", tab.hasAttribute("muted"));
    if (tab.group) star.setAttribute("data-rigel-group", tab.group.color || "");
    else star.removeAttribute("data-rigel-group");
    const key = favKey(tab);
    if (star.dataset.fav !== key) {
      star.dataset.fav = key;
      const old = star.querySelector(":scope > .rigel-fav");
      const neu = favicon(doc, tab, 18, true);
      if (old) old.replaceWith(neu);
      else star.prepend(neu);
    }
    syncBadge(star, tab);
    return star;
  };

  const makeStar = tab => {
    let star = stars$.get(tab);
    if (star) return updateStar(star, tab);
    star = el(doc, "div", { class: "rigel-star", role: "tab" });
    stars$.set(tab, star);
    bindTab(win, star, tab);
    star.addEventListener("mouseenter", () => {
      hovered = star.tab;
      renderIsland();
      if (star.tab) hover.enter(star, star.tab);
    });
    star.addEventListener("mouseleave", () => {
      hovered = null;
      renderIsland();
      hover.leave(star);
    });
    updateStar(star, tab);
    if (!firstRender) star.classList.add("entering");
    star.addEventListener("animationend", e => {
      if (e.animationName === "rigel-star-in") star.classList.remove("entering");
    });
    return star;
  };

  const chipFor = (c, take) => {
    const hasSel = c.tabs.some(t => t.selected);
    const sig = [c.group.label, c.group.color, c.tabs.length, !!c.group.collapsed, hasSel, groupLabelsOn(), !take.length,
      !!win.Rigel?.groups?.isPinned?.(c.group)].join("|");
    const hit = chips$.get(c.group);
    if (hit?.sig === sig) return hit.chip;
    const chip = groupChip(win, c.group, c.tabs.length, { hasSelected: hasSel });
    chip.classList.add("gs");
    if (!take.length) chip.classList.add("solo");
    chips$.set(c.group, { chip, sig });
    return chip;
  };

  const leave = node => {
    if (reducedMotion(win)) {
      dropNodes([node]);
      return;
    }
    node.tab = null;
    node.classList.remove("entering");
    node.classList.add("leaving");
    node.style.pointerEvents = "none";
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      dropNodes([node]);
      schedule();
    };
    node.addEventListener("transitionend", e => e.propertyName === "width" && end());
    win.setTimeout(end, 260);
  };

  const reconcile = desired => {
    const want = new Set(desired);
    const gone = [];
    for (const n of [...stars.children]) {
      if (want.has(n) || n.classList.contains("leaving")) continue;
      const closing = n.classList.contains("rigel-star") && n.tab && (n.tab.closing || !n.tab.isConnected);
      if (closing && !firstRender) leave(n);
      else gone.push(n);
    }
    dropNodes(gone);
    let cur = stars.firstElementChild;
    for (const n of desired) {
      while (cur && cur.classList.contains("leaving") && cur !== n) cur = cur.nextElementSibling;
      if (cur === n) {
        cur = cur.nextElementSibling;
        continue;
      }
      stars.insertBefore(n, cur);
    }
  };

  const build = () => {
    const tabs = liveTabs(gBrowser);
    const nodes = [];
    for (const c of clusterTabs(tabs)) {
      if (!c.group) {
        nodes.push(makeStar(c.tab));
        // Sabitlenmişler grubunun sonunu ince bir çizgi ayırır.
        const next = tabs[tabs.indexOf(c.tab) + 1];
        if (c.tab.pinned && next && !next.pinned) nodes.push(pinSep);
        continue;
      }
      // Grup: renkli kapsül. Düz kalır (sürükle-bırak çocukları doğrudan tarar): çip + üyeler, sınıflarla birleşir.
      // Daraltılmış grup tek çip olur; etkin sekme içindeyse çip vurgulanır.
      const members = c.group.collapsed ? [] : c.tabs;
      nodes.push(chipFor(c, members));
      members.forEach((tab, i) => {
        const star = makeStar(tab);
        star.classList.add("gm");
        star.classList.toggle("ge", i === members.length - 1);
        nodes.push(star);
      });
    }
    // gm/ge yalnız grup üyelerinde kalsın (sekme gruptan çıkınca düğüm yeniden kullanılır).
    for (const n of nodes) {
      if (n.classList.contains("rigel-star") && !n.tab?.group) n.classList.remove("gm", "ge");
    }
    const kept = win.Rigel?.groups?.saved?.().length ?? 0;
    groupsBtn.hidden = !kept;
    if (kept) {
      groupsCount.textContent = String(kept);
      groupsBtn.title = `Gruplar: ${kept} saklanan grup`;
    }
    allCount.textContent = String(tabs.length);
    // Çok sekmede şerit genişler: ada daralır ve sağa kayar (eşik sabit; sığma durumuna bağlı olmadığı için salınım yok).
    bar.toggleAttribute("data-crowded", tabs.length >= CROWDED_AT);
    return nodes;
  };

  // Tüm sekmeler şeritte durur ve kaydırılır: ölçüp yeniden çizme döngüsü yok, sığmayanlar için "+N" yok.
  const render = () => {
    reconcile(build());
    for (const [g] of chips$) if (!g.isConnected) chips$.delete(g);
    const sel = gBrowser.selectedTab;
    const selChanged = sel !== lastSel;
    lastSel = sel;
    if (selChanged) revealSelected(firstRender);
    queueFades();
    firstRender = false;
    renderIsland();
  };

  const watcher = watchTabs(win, d, render);
  schedule = watcher;
  const ro = new win.ResizeObserver(() => schedule());
  ro.observe(left);
  d.add(() => ro.disconnect());
  win.dump("[rigel] ada hazır\n");
  return () => d.run();
}

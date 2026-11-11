// "Tüm sekmeler" ızgarası: Ada şeridinin altında açılan açılır pencere. Sekme başına kart (simge, başlık, alan adı),
// sekme grupları başlıklarıyla, yazınca süzen arama kutusu (açılınca odakta). Oklar kartlar arasında gezer,
// Enter geçer, Delete/orta tık/× kapatır, Esc ya da dışarı tıklama kapatır.
// API: Rigel.tabGrid = { open(anchor), close(), toggle(anchor), isOpen() }

import { el, favicon, groupLabelsOn, groupName, icon, isNewTabSpec, liveTabs, tabLabel, tabUri, uriParts } from "../shell/common.mjs";
import { shownHost } from "../shell/urlsimple.mjs";

const fold = s => String(s ?? "").toLocaleLowerCase("tr").replace(/ı/g, "i");
const EVENTS = ["TabOpen", "TabClose", "TabSelect", "TabMove", "TabPinned", "TabUnpinned", "TabAttrModified", "TabGrouped", "TabUngrouped"];
const GROUP_EVENTS = ["TabGroupCreate", "TabGroupRemoved", "TabGroupUpdate", "TabGroupMoved", "TabGroupCollapse", "TabGroupExpand", "rigel:groups-changed"];

export function createTabGrid(win) {
  const doc = win.document;
  const { gBrowser } = win;
  let panel = null;
  let listEl = null;
  let search = null;
  let countEl = null;
  let cards = []; // { node, tab }
  let selTab = null;
  let raf = 0;
  let anchorEl = null;
  let kbd = false; // seçimi klavye mi taşıdı (fare üstüne gelince seçimi çalmasın)

  const hostOf = tab => {
    const parts = uriParts(tabUri(tab));
    if (parts.host) return shownHost(tabUri(tab), parts.host);
    return isNewTabSpec(parts.spec) ? "" : parts.spec;
  };

  function matches(tab, q) {
    return fold(`${tabLabel(tab)} ${tabUri(tab)?.spec ?? ""}`).includes(q);
  }

  function card(tab) {
    const cls = ["tg-card", tab.selected && "on", (tab.hasAttribute("pending") || tab.hasAttribute("discarded")) && "asleep",
      tab.pinned && "pinned", tab.hasAttribute("busy") && "busy"].filter(Boolean).join(" ");
    const sound = tab.hasAttribute("muted") ? "volumeOff" : tab.hasAttribute("soundplaying") ? "volume" : null;
    const node = el(doc, "div", {
      class: cls, role: "option", title: `${tabLabel(tab)}\n${tabUri(tab)?.spec ?? ""}`,
      "data-rigel-group": tab.group ? tab.group.color || "" : null,
    },
    el(doc, "span", { class: "tg-fav" }, favicon(doc, tab, 18)),
    el(doc, "span", { class: "tg-txt" },
      el(doc, "span", { class: "tg-t", text: tabLabel(tab) }),
      el(doc, "span", { class: "tg-h", text: hostOf(tab) || " " })),
    sound ? el(doc, "span", { class: "tg-snd" }, icon(doc, sound, 12)) : null,
    tab.pinned ? el(doc, "span", { class: "tg-pin" }, icon(doc, "pin", 11)) : null,
    el(doc, "button", {
      class: "tg-x", title: "Kapat",
      onclick: e => {
        e.stopPropagation();
        closeTab(tab);
      },
    }, icon(doc, "close", 12)));
    node.addEventListener("click", () => activate(tab));
    node.addEventListener("auxclick", e => {
      if (e.button === 1) {
        e.preventDefault();
        closeTab(tab);
      }
    });
    node.addEventListener("mousedown", e => e.button === 1 && e.preventDefault());
    node.addEventListener("mousemove", () => {
      if (kbd) kbd = false;
      else if (selTab !== tab) select(tab, false);
    });
    return node;
  }

  function sectionHead(text, color, group) {
    const head = el(doc, "div", { class: "tg-head" + (group ? " grp" : ""), "data-rigel-group": color ?? null, title: text });
    if (group) head.append(el(doc, "span", { class: "gdot" }));
    head.append(el(doc, "span", { class: "tg-hn", text }));
    if (group?.collapsed) head.append(el(doc, "span", { class: "tg-hc", text: "daraltılmış" }));
    return head;
  }

  function render() {
    raf = 0;
    if (!panel) return;
    const q = fold(search.value.trim());
    const all = liveTabs(gBrowser).filter(t => !q || matches(t, q));
    countEl.textContent = String(liveTabs(gBrowser).length);
    const frag = doc.createDocumentFragment();
    cards = [];
    let grid = null;
    let lastKey = null;
    const labelsOn = groupLabelsOn();
    all.forEach(tab => {
      const key = tab.group ? `g:${tab.group.id}` : tab.pinned ? "pinned" : "tabs";
      if (key !== lastKey) {
        lastKey = key;
        const showHead = tab.group || tab.pinned || all.some(t => t.group || t.pinned);
        if (showHead) {
          const text = tab.group ? (labelsOn || !tab.group.label ? groupName(tab.group) : "Grup") : tab.pinned ? "Sabitlenmiş" : "Sekmeler";
          frag.append(sectionHead(text, tab.group?.color, tab.group));
        }
        grid = el(doc, "div", { class: "tg-grid", role: "listbox" });
        frag.append(grid);
      }
      const node = card(tab);
      cards.push({ node, tab });
      grid.append(node);
    });
    if (!cards.length) frag.append(el(doc, "p", { class: "tg-empty", text: q ? "Eşleşen sekme yok" : "Sekme yok" }));
    listEl.replaceChildren(frag);
    if (!cards.some(c => c.tab === selTab)) selTab = cards.find(c => c.tab.selected)?.tab ?? cards[0]?.tab ?? null;
    paintSel(true);
  }

  function paintSel(scroll) {
    for (const c of cards) {
      const on = c.tab === selTab;
      c.node.classList.toggle("sel", on);
      c.node.setAttribute("aria-selected", String(on));
      if (on && scroll) c.node.scrollIntoView({ block: "nearest" });
    }
  }

  function select(tab, scroll = true) {
    selTab = tab;
    paintSel(scroll);
  }

  /** Ok tuşu: kartın ekrandaki konumuna göre en yakın komşu (yatay ±1, dikey bir alt/üst satır). */
  function step(dir) {
    if (!cards.length) return;
    const i = Math.max(0, cards.findIndex(c => c.tab === selTab));
    let next = i;
    if (dir === "left") next = Math.max(0, i - 1);
    else if (dir === "right") next = Math.min(cards.length - 1, i + 1);
    else {
      const cur = cards[i].node.getBoundingClientRect();
      const cx = cur.left + cur.width / 2;
      let best = null;
      for (let j = 0; j < cards.length; j++) {
        if (j === i) continue;
        const r = cards[j].node.getBoundingClientRect();
        const below = r.top > cur.top + cur.height / 2;
        const above = r.bottom < cur.top + cur.height / 2;
        if (dir === "down" ? !below : !above) continue;
        const dy = Math.abs(r.top - cur.top);
        const dx = Math.abs(r.left + r.width / 2 - cx);
        const score = dy * 4 + dx;
        if (!best || score < best.score) best = { j, score };
      }
      if (best) next = best.j;
    }
    kbd = true;
    select(cards[next].tab);
  }

  function activate(tab) {
    if (!tab?.isConnected) return;
    close();
    gBrowser.selectedTab = tab;
  }

  function closeTab(tab) {
    if (!tab?.isConnected || tab.closing) return;
    const i = cards.findIndex(c => c.tab === tab);
    if (selTab === tab) selTab = (cards[i + 1] ?? cards[i - 1])?.tab ?? null;
    gBrowser.removeTab(tab, { animate: false });
    // TabClose olayı yeniden çizer; arama kutusu odakta kalır.
    search?.focus();
  }

  function onKey(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      step(e.key === "ArrowDown" ? "down" : "up");
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      // Arama kutusunda imleç hareketi öncelikli; yalnız boşken ya da Alt ile kartlar gezilir.
      if (search.value && !e.altKey) return;
      e.preventDefault();
      step(e.key === "ArrowLeft" ? "left" : "right");
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selTab) activate(selTab);
    } else if (e.key === "Delete" && !search.value) {
      e.preventDefault();
      if (selTab) closeTab(selTab);
    }
  }

  const onBlur = () => close({ restoreFocus: false });

  function onOutside(e) {
    if (!panel || panel.contains(e.target) || anchorEl?.contains(e.target)) return;
    close();
  }

  const onTabEvent = () => {
    if (!panel || raf) return;
    raf = win.requestAnimationFrame(render);
  };

  function place() {
    const bar = doc.getElementById("rigel-ada") ?? doc.getElementById("navigator-toolbox");
    const top = (bar?.getBoundingClientRect().bottom ?? 48) + 6;
    const left = doc.querySelector("#rigel-ada .rigel-left")?.getBoundingClientRect().left ?? 12;
    const width = Math.min(760, win.innerWidth - 24);
    panel.style.top = `${Math.round(top)}px`;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.left = `${Math.round(Math.max(12, Math.min(left, win.innerWidth - width - 12)))}px`;
    panel.style.maxHeight = `${Math.max(240, win.innerHeight - top - 24)}px`;
  }

  function open(anchor = null) {
    if (panel) return;
    win.Rigel?.palette?.close?.({ restoreFocus: false });
    win.Rigel?.drawers?.close?.({ restoreFocus: false });
    anchorEl = anchor?.currentTarget ?? anchor ?? null;
    search = el(doc, "input", {
      type: "text", placeholder: "Sekmelerde ara", spellcheck: "false", autocomplete: "off", "aria-label": "Sekmelerde ara",
    });
    search.addEventListener("input", () => {
      selTab = null;
      render();
      if (!cards.some(c => c.tab === selTab)) selTab = cards[0]?.tab ?? null;
      paintSel(true);
    });
    search.addEventListener("keydown", onKey);
    countEl = el(doc, "span", { class: "tg-count" });
    listEl = el(doc, "div", { class: "tg-list" });
    panel = el(doc, "div", { id: "rigel-tabgrid", role: "dialog", "aria-label": "Tüm sekmeler" },
      el(doc, "label", { class: "tg-search" }, icon(doc, "search", 15), search, countEl),
      listEl);
    selTab = gBrowser.selectedTab;
    doc.documentElement.append(panel);
    place();
    render();
    // Seçili kart ortada görünsün.
    cards.find(c => c.tab === selTab)?.node.scrollIntoView({ block: "center" });
    search.focus();
    for (const t of EVENTS) gBrowser.tabContainer.addEventListener(t, onTabEvent);
    for (const t of GROUP_EVENTS) win.addEventListener(t, onTabEvent);
    win.addEventListener("mousedown", onOutside, true);
    win.addEventListener("resize", place);
    win.addEventListener("blur", onBlur);
    panel.dispatchEvent(new win.CustomEvent("rigel:tabgrid-open", { bubbles: true }));
  }

  function close({ restoreFocus = true } = {}) {
    if (!panel) return;
    for (const t of EVENTS) gBrowser.tabContainer.removeEventListener(t, onTabEvent);
    for (const t of GROUP_EVENTS) win.removeEventListener(t, onTabEvent);
    win.removeEventListener("mousedown", onOutside, true);
    win.removeEventListener("resize", place);
    win.removeEventListener("blur", onBlur);
    win.cancelAnimationFrame(raf);
    raf = 0;
    panel.remove();
    panel = listEl = search = countEl = null;
    cards = [];
    anchorEl = null;
    if (restoreFocus === true) gBrowser.selectedBrowser?.focus();
  }

  const toggle = anchor => (panel ? close() : open(anchor));
  return { open, close: () => close(), toggle, isOpen: () => !!panel, destroy: () => close({ restoreFocus: false }) };
}

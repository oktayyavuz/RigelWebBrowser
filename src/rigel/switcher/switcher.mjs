// Sekme geçişi: Ctrl+Tab basılı tutulurken son kullanılan sekmelerin küçük resimli şeridi.
// Hızlı basıp bırakınca (150 ms) arayüz görünmeden bir önceki sekmeye geçer.
//
//   rigel.switcher = "recent" (son kullanılan) | "order" (şerit sırası) | "off" (Firefox'un kendi davranışı)
//   Tab / → ileri, Shift+Tab / ← geri, W ya da Delete vurgulananı kapatır, Esc vazgeçer, Ctrl bırakılınca geçer.
//
// Tuşlar pencerede yakalama evresinde alınır. preventDefault, Firefox'un tabbox ve ctrlTab işleyicilerini
// (ikisi de sistem grubunda, defaultPrevented'a bakar) ve sayfaya iletimi durdurur; Firefox'un durumuna dokunulmaz.

import { dropNodes, el, favicon, icon, liveTabs, reducedMotion, tabLabel, tabUri, uriParts } from "../shell/common.mjs";
import { Disposer } from "../zen/util.mjs";
import { afterRemove, Lru, MODES, recentOrder, step, stripMetrics, thumbOrder } from "./order.mjs";

const PREF = "rigel.switcher";
const KEYMAP_PREF = "rigel.keymap.custom";
const SHEET = "chrome://userscripts/content/switcher/switcher.css";
const SHOW_DELAY = 150;
const THUMB_W = 240;
const THUMB_H = 150;
const THUMB_MAX = 24;
const THUMB_FRESH = 10_000;
const THUMB_KEEP = 120_000;
const THUMB_PARALLEL = 3;

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const { gBrowser } = win;
  if (!gBrowser || root.hasAttribute("taskbartab")) return null;
  const Rigel = (win.Rigel ??= {});
  const d = new Disposer();
  const { KeyboardLockUtils } = ChromeUtils.importESModule("resource://gre/modules/KeyboardLockUtils.sys.mjs");

  Services.prefs.getDefaultBranch("").setStringPref(PREF, "recent");
  win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);

  const mode = () => {
    const m = Services.prefs.getStringPref(PREF, "recent");
    return MODES.includes(m) ? m : "recent";
  };
  // Kullanıcı komuta başka tuş verdiyse Ctrl+Tab Firefox'ta kalır.
  const ownsKey = id => {
    try {
      const o = JSON.parse(Services.prefs.getStringPref(KEYMAP_PREF, "{}"));
      return !Object.hasOwn(o ?? {}, id) || /^Ctrl\+(Shift\+)?Tab$/.test(o[id]);
    } catch {
      return true;
    }
  };

  const thumbs = new Lru(THUMB_MAX); // sekme → { canvas, at }
  let dropTimer = 0;
  let session = null; // { tabs, index, timer, ui, busy, closing }

  // --- Oturum --------------------------------------------------------------------------
  function begin(dir) {
    const tabs = liveTabs(gBrowser);
    if (tabs.length < 2) return;
    const list = mode() === "order" ? tabs : recentOrder(tabs, gBrowser.selectedTab);
    const from = Math.max(0, list.indexOf(gBrowser.selectedTab));
    session = { tabs: list, index: step(from, dir, list.length), timer: 0, ui: null, busy: 0, closing: false, mouse: null };
    session.timer = win.setTimeout(show, SHOW_DELAY);
  }

  function end() {
    if (!session) return;
    win.clearTimeout(session.timer);
    const { ui } = session;
    session = null;
    if (ui) {
      dropNodes([ui.box]);
      win.clearTimeout(dropTimer);
      dropTimer = win.setTimeout(() => thumbs.clear(), THUMB_KEEP);
    }
  }

  function commit() {
    const tab = session?.tabs[session.index];
    end();
    if (tab?.isConnected && !tab.closing && tab !== gBrowser.selectedTab) gBrowser.selectedTab = tab;
  }

  function move(delta, held) {
    session.index = step(session.index, delta, session.tabs.length, held);
    paint();
  }

  function closeAt(i) {
    const tab = session?.tabs[i];
    if (!tab) return;
    if (tab.pinned) {
      say("Sabit sekme buradan kapatılmaz");
      return;
    }
    const mine = session;
    mine.closing = true;
    gBrowser.removeTab(tab, { animate: false });
    mine.closing = false;
  }

  function onTabGone(tab) {
    thumbs.delete(tab);
    const i = session?.tabs.indexOf(tab) ?? -1;
    if (i < 0) return;
    session.tabs.splice(i, 1);
    session.index = afterRemove(session.index, i, session.tabs.length);
    if (session.tabs.length < 2) {
      commit();
      return;
    }
    if (session.ui) {
      dropNodes([session.ui.cards.splice(i, 1)[0]]);
      layout();
      paint();
    }
  }

  // --- Görünüm -------------------------------------------------------------------------
  function show() {
    if (!session || session.ui) return;
    win.clearTimeout(dropTimer);
    const strip = el(doc, "div", { class: "rgl-sw-strip", role: "listbox", "aria-label": "Açık sekmeler", "aria-orientation": "horizontal" });
    const cards = session.tabs.map(card);
    strip.append(...cards);
    const name = el(doc, "span", { class: "rgl-sw-name" });
    const host = el(doc, "span", { class: "rgl-sw-host" });
    const count = el(doc, "span", { class: "rgl-sw-count" });
    const live = el(doc, "span", { class: "rgl-sw-live", role: "status", "aria-live": "polite" });
    const hint = (key, text) => el(doc, "span", { class: "rgl-sw-hint" }, el(doc, "kbd", { text: key }), text);
    const box = el(doc, "div", { id: "rigel-switcher" },
      el(doc, "div", { class: "rgl-sw-card" }, strip,
        el(doc, "div", { class: "rgl-sw-foot" }, count, el(doc, "span", { class: "rgl-sw-now" }, name, host),
          hint("W", "kapat"), hint("Esc", "vazgeç")), live));
    box.addEventListener("mousedown", e => {
      e.preventDefault();
      if (!e.target.closest(".rgl-sw-card")) end();
    });
    box.addEventListener("mousemove", onMouse);
    box.addEventListener("click", e => {
      const i = cardIndex(e.target);
      if (i < 0 || e.button !== 0) return;
      session.index = i;
      commit();
    });
    box.addEventListener("auxclick", e => {
      const i = cardIndex(e.target);
      if (e.button === 1 && i >= 0) closeAt(i);
    });
    box.addEventListener("contextmenu", e => e.preventDefault());
    box.addEventListener("wheel", e => {
      e.preventDefault();
      const delta = Math.sign(e.deltaY || e.deltaX);
      if (delta && session) move(delta, true);
    });
    session.ui = { box, strip, cards, name, host, count, live };
    layout();
    root.append(box);
    paint(true);
  }

  const cardIndex = node => session?.ui?.cards.indexOf(node.closest?.(".rgl-sw-tab")) ?? -1;

  // Şerit farenin altında belirince vurgu kaymasın: yalnız gerçek hareket seçer.
  function onMouse(e) {
    if (!session) return;
    if (!e.ctrlKey) {
      commit(); // Ctrl'nin bırakıldığı an kaçtı
      return;
    }
    const at = `${e.screenX},${e.screenY}`;
    const first = session.mouse === null;
    if (session.mouse === at) return;
    session.mouse = at;
    if (first) return;
    const i = cardIndex(e.target);
    if (i >= 0 && i !== session.index) {
      session.index = i;
      paint(false, false);
    }
  }

  const asleep = tab => tab.hasAttribute("pending") || tab.hasAttribute("discarded") || !tab.linkedPanel;

  function card(tab, i) {
    const label = tabLabel(tab);
    const sleeping = asleep(tab);
    const shot = el(doc, "span", { class: "rgl-sw-shot" }, el(doc, "span", { class: "rgl-sw-big" }, favicon(doc, tab, 30)));
    const kept = thumbs.get(tab);
    if (kept) shot.append(kept.canvas);
    if (sleeping) shot.append(el(doc, "span", { class: "rgl-sw-tag", text: "Uyuyor" }));
    return el(doc, "div", {
      class: "rgl-sw-tab" + (sleeping ? " asleep" : ""), role: "option", id: `rigel-sw-${i}`, "aria-label": label,
      "data-rigel-group": tab.group?.color || null,
    }, shot, el(doc, "span", { class: "rgl-sw-meta" }, favicon(doc, tab, 14), el(doc, "span", { class: "rgl-sw-title", text: label }),
      tab.pinned ? icon(doc, "pin", 12) : null,
      tab.muted ? icon(doc, "volumeOff", 12) : tab.soundPlaying ? icon(doc, "volume", 12) : null));
  }

  function layout() {
    const { ui, tabs } = session;
    const m = stripMetrics(tabs.length, win.innerWidth);
    ui.shown = m.shown;
    ui.box.style.setProperty("--sw-card", m.card + "px");
    ui.box.style.setProperty("--sw-view", m.view + "px");
  }

  function paint(first = false, scroll = true) {
    const { ui, tabs, index } = session;
    if (!ui) return;
    const tab = tabs[index];
    ui.cards.forEach((c, i) => {
      c.setAttribute("aria-selected", String(i === index));
      c.classList.toggle("sel", i === index);
    });
    ui.strip.setAttribute("aria-activedescendant", ui.cards[index].id);
    const label = tabLabel(tab);
    ui.name.textContent = label;
    const { host, spec } = uriParts(tabUri(tab));
    ui.host.textContent = /^https?:/.test(spec) && host !== label ? host : "";
    ui.count.textContent = `${index + 1}/${tabs.length}`;
    ui.live.textContent = `${label}, ${index + 1} / ${tabs.length}`;
    if (scroll) {
      const c = ui.cards[index];
      ui.strip.scrollTo({
        left: c.offsetLeft - (ui.strip.clientWidth - c.offsetWidth) / 2,
        behavior: first || reducedMotion(win) ? "instant" : "smooth",
      });
    }
    pump();
  }

  function say(text) {
    if (!session?.ui) return;
    session.ui.host.textContent = text;
    session.ui.live.textContent = text;
  }

  // --- Küçük resimler --------------------------------------------------------------------
  // Uyuyan sekme uyandırılmaz; süreci olmayan sekmede simge + başlık kartı kalır.
  const canShoot = tab => !asleep(tab) && !tab.closing && !!tab.linkedBrowser?.browsingContext?.currentWindowGlobal &&
    !!win.PageThumbs?.captureTabPreviewThumbnail;

  function pump() {
    const mine = session;
    if (!mine?.ui) return;
    mine.asked ??= new Set();
    for (const i of thumbOrder(mine.index, mine.tabs.length, mine.ui.shown)) {
      if (mine.busy >= THUMB_PARALLEL) return;
      const tab = mine.tabs[i];
      if (mine.asked.has(tab)) continue;
      mine.asked.add(tab);
      const kept = thumbs.get(tab);
      if ((kept && Date.now() - kept.at < THUMB_FRESH) || !canShoot(tab)) continue;
      mine.busy++;
      shoot(tab).then(canvas => {
        mine.busy--;
        if (canvas && tab.isConnected && !tab.closing) {
          thumbs.set(tab, { canvas, at: Date.now() });
          const c = session === mine ? mine.ui.cards[mine.tabs.indexOf(tab)] : null;
          const shot = c?.querySelector(".rgl-sw-shot");
          if (shot) {
            const old = shot.querySelector("canvas");
            shot.append(canvas);
            old?.remove();
          }
        }
        if (session === mine) pump();
      });
    }
  }

  async function shoot(tab) {
    const canvas = el(doc, "canvas");
    const scale = Math.min(2, Math.max(1, win.devicePixelRatio));
    canvas.width = THUMB_W * scale;
    canvas.height = THUMB_H * scale;
    try {
      return (await win.PageThumbs.captureTabPreviewThumbnail(tab.linkedBrowser, canvas)) ? canvas : null;
    } catch {
      return null;
    }
  }

  // --- Tuşlar --------------------------------------------------------------------------
  const eat = e => {
    e.preventDefault();
    e.stopPropagation();
  };

  function onKeyDown(e) {
    if (!session) {
      if (e.key !== "Tab" || !e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      if (mode() === "off" || !ownsKey(e.shiftKey ? "switcher.back" : "switcher.next")) return;
      if (e.target.ownerDocument && KeyboardLockUtils.mustWaitForKeyboardLockRequestedReply(e)) return;
      eat(e);
      begin(e.shiftKey ? -1 : 1);
      return;
    }
    if (["Control", "Shift", "Alt", "AltGraph", "Meta", "CapsLock"].includes(e.key)) {
      eat(e);
      return;
    }
    if (!e.ctrlKey) {
      commit(); // Ctrl'nin bırakıldığı an kaçtı; tuş sahibine gitsin
      return;
    }
    switch (e.key) {
      case "Tab": eat(e); move(e.shiftKey ? -1 : 1, e.repeat); break;
      case "ArrowRight": case "ArrowDown": eat(e); move(1, e.repeat); break;
      case "ArrowLeft": case "ArrowUp": eat(e); move(-1, e.repeat); break;
      case "Home": eat(e); session.index = 0; paint(); break;
      case "End": eat(e); session.index = session.tabs.length - 1; paint(); break;
      case "Enter": case " ": eat(e); commit(); break;
      case "Escape": case "Backspace": eat(e); end(); break;
      case "Delete": case "w": case "W":
        eat(e);
        if (!e.repeat) {
          show();
          closeAt(session.index);
        }
        break;
      default: end(); // başka bir kısayol: şerit çekilir, tuş yoluna devam eder
    }
  }

  function onKeyUp(e) {
    if (!session) return;
    eat(e);
    if (e.key === "Control") commit();
  }

  d.on(win, "keydown", onKeyDown, true);
  d.on(win, "keyup", onKeyUp, true);
  d.on(win, "keypress", e => session && eat(e), true);
  // Pencere odağı giderse Ctrl'nin bırakıldığı duyulmaz: şerit geçmeden kapanır.
  d.on(win, "deactivate", end);
  d.on(win, "sizemodechange", end);
  d.on(win, "resize", () => {
    if (!session?.ui) return;
    layout();
    paint(true);
  });
  d.on(gBrowser.tabContainer, "TabClose", e => onTabGone(e.target));
  d.on(gBrowser.tabContainer, "TabHide", e => onTabGone(e.target));
  d.on(gBrowser.tabContainer, "TabSelect", () => {
    if (session && !session.closing) end();
  });
  const onMemory = { observe: () => thumbs.clear() };
  Services.obs.addObserver(onMemory, "memory-pressure");
  d.add(() => Services.obs.removeObserver(onMemory, "memory-pressure"));

  // --- Komutlar ------------------------------------------------------------------------
  function jump(dir) {
    if (session) return;
    begin(dir);
    commit();
  }
  const specs = [
    { id: "switcher.next", label: "Son kullanılan sekmeye geç", icon: "tab", keys: ["Ctrl+Tab"], sub: "basılı tut: önizlemeli şerit",
      keywords: "sekme geçiş önceki ctrl tab", when: () => liveTabs(gBrowser).length > 1, run: () => jump(1) },
    { id: "switcher.back", label: "Sekmeler arasında geriye git", icon: "tab", keys: ["Ctrl+Shift+Tab"], hidden: true, run: () => jump(-1) },
  ];
  const register = () => {
    if (!Rigel.commands) return;
    for (const s of specs) Rigel.commands.register(s);
  };
  register();
  d.on(win, "rigel:components-ready", register);
  d.add(() => specs.forEach(s => Rigel.commands?.unregister?.(s.id)));

  return {
    destroy() {
      end();
      win.clearTimeout(dropTimer);
      thumbs.clear();
      d.run();
    },
  };
}

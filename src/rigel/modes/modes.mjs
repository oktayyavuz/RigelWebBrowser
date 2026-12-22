// Çalışma kipleri, pencere tarafı: seçici (Ctrl+Alt+M), şeritteki gösterge, palet komutları ve kipin pencerede
// yaptığı işler (panel açma, odak oturumu). Kayıt ve geçiş: store.sys.mjs.
//
//   Rigel.modes = { open(), close(), toggle(), apply(id), active(), list(), next(), store }

import { BASE_ID, effective, summary } from "./core.mjs";
import { miniature } from "./view.mjs";
import { Disposer, el } from "../zen/util.mjs";
import { dropNodes } from "../shell/common.mjs";

const { Modes, TOPIC } = ChromeUtils.importESModule("chrome://userscripts/content/modes/store.sys.mjs");
const BASE = "chrome://userscripts/content/modes/";
const SHEETS = [BASE + "view.css", BASE + "modes.css"];
const CHIP_PREF = "rigel.modes.chip"; // auto (Günlük'te gizli) | always | hidden

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  if (root.hasAttribute("taskbartab")) return null;
  const Rigel = (win.Rigel ??= {});
  const d = new Disposer();
  const toast = (t, o) => Rigel.toast?.(t, o);
  Services.prefs.getDefaultBranch("").setStringPref(CHIP_PREF, "auto");

  for (const s of SHEETS) {
    win.windowUtils.loadSheetUsingURIString(s, win.windowUtils.AUTHOR_SHEET);
    d.add(() => {
      try {
        win.windowUtils.removeSheetUsingURIString(s, win.windowUtils.AUTHOR_SHEET);
      } catch {}
    });
  }

  // ---- Seçici -------------------------------------------------------------------------------------------------
  let view = null; // { node, items, sel, … }

  function build() {
    const list = el(doc, "div", { class: "rgl-md-list", role: "listbox", tabindex: "0", "aria-label": "Çalışma kipleri" });
    const mini = miniature(doc);
    const name = el(doc, "h2", { class: "rgl-md-name" });
    const note = el(doc, "p", { class: "rgl-md-note" });
    const facts = el(doc, "ul", { class: "rgl-md-facts" });
    const go = el(doc, "button", { type: "button", class: "rgl-md-btn primary", onclick: () => choose() });
    const keep = el(doc, "button", {
      type: "button", class: "rgl-md-btn", text: "Değişiklikleri bu kipe kaydet",
      onclick: () => {
        const m = Modes.keepDrift();
        if (m) toast(`${m.name} kipi güncellendi`);
        fill();
      },
    });
    const create = el(doc, "button", { type: "button", class: "rgl-md-btn", text: "Şu anki halden yeni kip", onclick: () => createDialog() });
    const edit = el(doc, "button", {
      type: "button", class: "rgl-md-btn", text: "Kipleri düzenle",
      onclick: () => {
        close();
        Rigel.settings?.open("kipler");
      },
    });
    const card = el(doc, "div", { class: "rgl-md", role: "dialog", "aria-modal": "true", "aria-label": "Çalışma kipi seç" },
      list,
      el(doc, "div", { class: "rgl-md-side" }, mini.node, el(doc, "div", { class: "rgl-md-text" }, name, note, facts), go),
      el(doc, "footer", { class: "rgl-md-foot" }, create, keep, el(doc, "span", { class: "sp" }), edit));
    const node = el(doc, "div", { id: "rigel-modes", onmousedown: e => { if (e.target === node) close(); } }, card);
    node.addEventListener("keydown", onKey);
    return { node, list, mini, name, note, facts, go, keep, items: [], sel: 0, back: doc.activeElement };
  }

  function fill() {
    if (!view) return;
    const modes = Modes.list();
    const active = Modes.activeId();
    view.modes = modes;
    view.sel = Math.max(0, modes.findIndex(m => m.id === (view.want ?? active)));
    view.items = modes.map((m, i) => el(doc, "div", {
      class: "rgl-md-item", role: "option", id: `rgl-md-${m.id}`,
      onmousemove: () => select(i),
      onclick: () => {
        select(i);
        choose();
      },
    }, el(doc, "span", { class: "dot" + (m.id === active ? " on" : "") }), el(doc, "span", { class: "n", text: m.name }),
      m.id === active ? el(doc, "small", { text: "açık" }) : null,
      i < 9 ? el(doc, "kbd", { text: String(i + 1) }) : null));
    view.list.replaceChildren(...view.items);
    view.keep.hidden = active === BASE_ID || !Object.keys(Modes.drift()).length;
    select(view.sel, true);
  }

  function select(i, force = false) {
    if (!view || (!force && i === view.sel)) return;
    view.sel = i;
    const m = view.modes[i];
    view.items.forEach((n, k) => n.setAttribute("aria-selected", String(k === i)));
    view.items[i].scrollIntoView({ block: "nearest" });
    view.list.setAttribute("aria-activedescendant", view.items[i].id);
    view.mini.update(effective(m, Modes.baseState()), m.panel);
    view.name.textContent = m.name;
    view.note.textContent = m.note;
    view.note.hidden = !m.note;
    view.facts.replaceChildren(...summary(m).map(t => el(doc, "li", { text: t })));
    const on = m.id === Modes.activeId();
    view.go.textContent = on ? "Bu kip açık" : m.id === BASE_ID ? "Günlük'e dön" : `${m.name} kipine geç`;
    view.go.disabled = on && !Object.keys(Modes.drift()).length;
    if (on && !view.go.disabled) view.go.textContent = "Kipin ilk haline dön";
  }

  function choose() {
    const m = view?.modes[view.sel];
    if (!m) return;
    close();
    api.apply(m.id);
  }

  function onKey(e) {
    const n = view.modes.length;
    const inList = !e.target.closest?.("button");
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      view.list.focus();
      select((view.sel + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Home") select(0);
    else if (e.key === "End") select(n - 1);
    else if (e.key === "Enter" && inList) choose();
    else if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && Number(e.key) <= n) {
      select(Number(e.key) - 1);
      choose();
    } else if (e.key === "Tab") {
      const stops = [view.list, ...view.node.querySelectorAll("button:not([hidden], :disabled)")];
      const at = stops.indexOf(doc.activeElement);
      stops[(at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  function open() {
    if (view) return;
    Rigel.palette?.close?.();
    view = build();
    root.append(view.node);
    fill();
    view.list.focus();
  }
  function close() {
    if (!view) return;
    const { node, back } = view;
    view = null;
    const had = node.contains(doc.activeElement);
    dropNodes([node]);
    if (had) (back?.isConnected ? back : win.gBrowser.selectedBrowser)?.focus?.();
  }

  async function createDialog() {
    close();
    const r = await Rigel.dialog?.form({
      title: "Yeni kip", message: "Şu anki düzen, kompakt mod, yer imi çubuğu, web panelleri ve bildirim ayarı kaydedilir.", okLabel: "Oluştur",
      fields: [{ key: "name", type: "text", label: "Kipin adı", placeholder: "Örneğin Fatura günü", required: true, maxlength: 40 }],
    });
    if (!r) return;
    const m = Modes.create(r.name, { panel: Rigel.notes?.isOpen?.() ? "notes" : Rigel.webpanels?.isOpen?.() ? "web" : "none" });
    api.apply(m.id);
  }

  // ---- Kipin pencerede yaptıkları -------------------------------------------------------------------------------
  let opened = ""; // kipin açtığı panel; kipten çıkınca yalnız o kapanır

  function openPanel(kind) {
    if (kind === "notes") {
      if (!Rigel.notes || Rigel.notes.isOpen?.()) return;
      Rigel.notes.open();
      opened = "notes";
    } else if (kind === "web") {
      const wp = Rigel.webpanels;
      if (!wp || wp.isOpen()) return;
      const first = wp.list()[0];
      if (!first) {
        toast("Web panelin yok. Sağdaki şeritten + ile bir site ekle.", { error: false });
        return;
      }
      wp.open(first.id, { focus: false });
      opened = "web";
    }
  }
  function closePanel(kind) {
    if (kind === "notes") Rigel.notes?.close?.();
    else if (kind === "web") Rigel.webpanels?.close?.();
  }
  function runWindowSide(mode) {
    if (mode.panel === "none") {
      closePanel("notes");
      closePanel("web");
      opened = "";
    } else if (opened && opened !== mode.panel) {
      closePanel(opened);
      opened = "";
    }
    openPanel(mode.panel);
    if (mode.focus && !Rigel.focus?.active?.()) Rigel.focus?.start?.({ minutes: mode.focus });
  }

  const isTop = () => Services.wm.getMostRecentWindow("navigator:browser") === win;
  const obs = {
    observe(_s, _t, data) {
      const { id, prev, source } = JSON.parse(data);
      fill();
      paintChips();
      syncCommands();
      if (source === "edit") return;
      if (isTop()) {
        // Düzen değişirken paneller yeniden yerleşir; kip panelini düzen oturunca aç.
        win.setTimeout(() => runWindowSide(Modes.active()), 60);
        if (source === "schedule") toast(`Program: ${Modes.active().name} kipi açıldı`);
        else if (id !== prev && source === "manual") toast(id === BASE_ID ? "Günlük ayarlarına döndün" : `${Modes.active().name} kipi açık`);
      }
    },
  };
  Services.obs.addObserver(obs, TOPIC);
  d.add(() => Services.obs.removeObserver(obs, TOPIC));
  // Gizli pencere alan değiştirmez; alan olayı yalnız öndeki pencereden dikkate alınır.
  d.on(win, "rigel:space-changed", e => {
    if (isTop() && e.detail?.id) Modes.onSpace(e.detail.id);
  });

  // ---- Şeritteki gösterge ---------------------------------------------------------------------------------------
  let chip = null;

  function paintChips() {
    if (!chip) return;
    const m = Modes.active();
    const how = Services.prefs.getStringPref(CHIP_PREF, "auto");
    chip.node.hidden = how === "hidden" || (how !== "always" && m.id === BASE_ID);
    chip.mini.update(effective(m, Modes.baseState()), m.panel);
    chip.name.textContent = m.name;
    chip.node.title = `Çalışma kipi: ${m.name} (Ctrl+Alt+M)`;
    chip.node.setAttribute("aria-label", chip.node.title);
  }
  const SLOTS = {
    ada: () => [doc.querySelector("#rigel-ada .rigel-left"), ".rigel-stars"],
    dock: () => [doc.querySelector("#rigel-dock .rigel-dock-body"), ""],
    komuta: () => [doc.getElementById("rigel-komuta"), ".rigel-komuta-logo + *"],
    klasik: () => [doc.getElementById("nav-bar"), ""],
    yanpanel: () => [doc.getElementById("rigel-side-bottom"), ""],
  };
  function mountChip() {
    chip?.node.remove();
    chip = null;
    const kind = root.getAttribute("data-rigel-layout");
    const [parent, before] = SLOTS[kind]?.() ?? [];
    if (!parent) return;
    const mini = miniature(doc, { small: true });
    const name = el(doc, "span", { class: "name" });
    const node = el(doc, "button", { type: "button", class: "rgl-modechip", "data-kind": kind, onclick: () => toggle() }, mini.node, name);
    parent.insertBefore(node, before ? parent.querySelector(before) : parent.firstChild);
    chip = { node, mini, name };
    paintChips();
  }
  d.on(win, "rigel:layout-changed", mountChip);
  d.pref(CHIP_PREF, paintChips);
  d.add(() => chip?.node.remove());

  // ---- Komutlar -------------------------------------------------------------------------------------------------
  let ids = [];
  function syncCommands() {
    const reg = Rigel.commands;
    if (!reg) return;
    for (const id of ids) reg.unregister(id);
    ids = [];
    const put = c => {
      reg.register(c);
      ids.push(c.id);
    };
    put({ id: "mode.picker", label: "Çalışma kipi seç", sub: "düzen, paneller ve bildirimler birlikte", icon: "layout", keys: ["Ctrl+Alt+M"], bind: true, run: toggle });
    for (const m of Modes.list()) {
      put({
        id: `mode.${m.id}`, label: `Kip: ${m.name}`, icon: "layout", keywords: "kip çalışma düzeni mod",
        sub: () => (Modes.activeId() === m.id ? "açık" : summary(m).slice(0, 2).join(", ")), run: () => api.apply(m.id),
      });
    }
    put({ id: "mode.keep", label: () => `Değişiklikleri ${Modes.active().name} kipine kaydet`, icon: "check",
      when: () => Object.keys(Modes.drift()).length > 0, run: () => Modes.keepDrift() });
    put({ id: "mode.new", label: "Şu anki halden yeni kip", icon: "plus", run: createDialog });
  }
  d.add(() => {
    for (const id of ids) Rigel.commands?.unregister?.(id);
  });

  function toggle() {
    if (view) close();
    else open();
  }
  const api = {
    open, close, toggle,
    isOpen: () => !!view,
    list: () => Modes.list(),
    active: () => Modes.active(),
    apply: id => Modes.apply(id),
    next() {
      const l = Modes.list();
      return Modes.apply(l[(l.findIndex(m => m.id === Modes.activeId()) + 1) % l.length].id);
    },
    store: Modes,
  };
  Rigel.modes = api;

  if (Rigel.commands) syncCommands();
  else d.on(win, "rigel:components-ready", syncCommands, { once: true });
  mountChip();
  Modes.start();

  return {
    destroy() {
      view?.node.remove();
      view = null;
      d.run();
      if (Rigel.modes === api) delete Rigel.modes;
    },
  };
}

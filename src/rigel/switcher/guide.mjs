// Kısayol kılavuzu: kısayolu olan bütün komutlar kategorilere ayrılmış tek ekranda. Ctrl+/ ve F1 ile açılır.
// Türkçe Q'da "/" Shift+7'dedir; bu yüzden Ctrl+Shift+7 de sayılır. Kullanıcı komuta başka tuş verdiyse yalnız o çalışır.
//
//   Rigel.guide = { open(), close(), toggle(), isOpen() }

import { dropNodes, el, icon } from "../shell/common.mjs";
import { Disposer } from "../zen/util.mjs";
import { categoryOf, CATEGORIES, comboOfKey, groupRows, keyParts, matches } from "./categories.mjs";

const SHEET = "chrome://userscripts/content/switcher/guide.css";
const KEYMAP_PREF = "rigel.keymap.custom";
const COMMAND = "guide.open";

// Paletin göstermediği ama her zaman çalışan tuşlar; başka bir satırın yinelemesi olanlar kılavuza girmez.
const ALWAYS = new Set(["palette", "address", "switcher.back"]);
const SKIP = /^(zen\.space\.key\d|zen\.glance\.close)/;

// Komut kaydında olmayan Firefox tuşları. Gerçek birleşim <key> öğesinden okunur (işletim sistemine göre değişir).
const NATIVE = [
  { id: "back", label: "Geri", keyId: "goBackKb", cmd: "Browser:Back" },
  { id: "forward", label: "İleri", keyId: "goForwardKb", cmd: "Browser:Forward" },
  { id: "tab.first", label: "1–8. sekmeye geç", keyId: "key_selectTab1", range: "1…8" },
  { id: "tab.last", label: "Son sekmeye geç", keyId: "key_selectLastTab", run: win => win.gBrowser.selectTabAtIndex(-1) },
  { id: "zoomIn", label: "Yakınlaştır", keyId: "key_fullZoomEnlarge", cmd: "cmd_fullZoomEnlarge" },
  { id: "zoomOut", label: "Uzaklaştır", keyId: "key_fullZoomReduce", cmd: "cmd_fullZoomReduce" },
  { id: "savePage", label: "Sayfayı kaydet", keyId: "key_savePage", cmd: "Browser:SavePage" },
  { id: "window.new", label: "Yeni pencere", keyId: "key_newNavigator", cmd: "cmd_newNavigator" },
];

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  if (root.hasAttribute("taskbartab")) return null;
  const Rigel = (win.Rigel ??= {});
  const d = new Disposer();
  win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);

  let ui = null; // { box, input, body }

  // --- Satırlar ------------------------------------------------------------------------
  function collect() {
    const all = Rigel.commands?.list({ all: true }) ?? [];
    const usable = new Set((Rigel.commands?.list() ?? []).map(c => c.id));
    const rows = all.filter(c => c.keys.length && !SKIP.test(c.id)).map(c => ({
      id: c.id, label: c.label, keys: c.keys, on: usable.has(c.id) || ALWAYS.has(c.id), run: () => c.run(),
    }));
    const known = new Set(rows.map(r => r.id));
    for (const n of NATIVE) {
      const k = doc.getElementById(n.keyId);
      if (!k || known.has(n.id) || k.getAttribute("disabled") === "true") continue;
      let combo = comboOfKey({ modifiers: k.getAttribute("modifiers") ?? "", key: k.getAttribute("key") ?? "", keycode: k.getAttribute("keycode") ?? "" });
      if (!combo) continue;
      if (n.range) combo = combo.replace(/1$/, n.range);
      const cmd = n.cmd && doc.getElementById(n.cmd);
      const run = n.run ? () => n.run(win) : cmd ? () => cmd.doCommand() : null;
      rows.push({ id: n.id, label: n.label, keys: [combo], on: !!run && !cmd?.hasAttribute("disabled"), info: !run, run });
    }
    for (const r of rows) {
      r.cat = categoryOf(r.id);
      r.catLabel = CATEGORIES.find(c => c.id === r.cat).label;
    }
    return rows;
  }

  function row(r) {
    const keys = el(doc, "span", { class: "rgl-gd-keys" });
    r.keys.forEach((combo, i) => {
      if (i) keys.append(el(doc, "i", { text: "ya da" }));
      keys.append(el(doc, "span", { class: "rgl-gd-combo" }, ...keyParts(combo).map(p => el(doc, "kbd", { class: /^[←→↑↓]$/.test(p) ? "arrow" : null, text: p }))));
    });
    const kids = [el(doc, "span", { class: "rgl-gd-label", text: r.label, title: r.label }), keys];
    if (r.info) return el(doc, "div", { class: "rgl-gd-row info" }, ...kids);
    const b = el(doc, "button", {
      class: "rgl-gd-row", type: "button", title: r.on ? null : "Şu an kullanılamaz",
      onclick: () => {
        close();
        r.run();
      },
    }, ...kids);
    b.disabled = !r.on;
    return b;
  }

  function render() {
    const query = ui.input.value.trim();
    const rows = query ? ui.rows.filter(r => matches(r, query)) : ui.rows;
    const groups = groupRows(rows);
    ui.body.replaceChildren(...groups.map(g => el(doc, "section", { "aria-labelledby": `rigel-gd-${g.id}` },
      el(doc, "h3", { id: `rigel-gd-${g.id}`, text: g.label }), ...g.rows.map(row))));
    ui.body.scrollTop = 0;
    ui.none.hidden = !!groups.length;
    if (!groups.length) ui.noneText.textContent = `“${query}” için kısayol yok. Kısayolu olmayan komutlar palette durur.`;
  }

  // --- Aç / kapat ----------------------------------------------------------------------
  function open() {
    if (ui) {
      ui.input.focus();
      return;
    }
    Rigel.palette?.close?.({ restoreFocus: false });
    if (Rigel.drawers?.isOpen?.()) Rigel.drawers.close({ restoreFocus: false });
    const input = el(doc, "input", { type: "text", placeholder: "Komut ya da tuş ara", "aria-label": "Kısayollarda ara", spellcheck: "false", oninput: render });
    const body = el(doc, "div", { class: "rgl-gd-body" });
    const noneText = el(doc, "p");
    const none = el(doc, "div", { class: "rgl-gd-none", role: "status", hidden: true }, noneText,
      el(doc, "button", {
        class: "rgl-gd-btn", type: "button", onclick: () => {
          const query = input.value;
          close({ restoreFocus: false });
          Rigel.palette?.open?.({ query });
        },
      }, "Palette ara"));
    const box = el(doc, "div", { id: "rigel-guide", role: "dialog", "aria-modal": "true", "aria-labelledby": "rigel-gd-title" },
      el(doc, "header", {},
        el(doc, "h2", { id: "rigel-gd-title", text: "Kısayollar" }),
        el(doc, "label", { class: "rgl-gd-search" }, icon(doc, "search", 15), input),
        el(doc, "button", {
          class: "rgl-gd-btn", type: "button", onclick: () => {
            close({ restoreFocus: false });
            Rigel.settings?.open("kisayollar");
          },
        }, icon(doc, "edit", 14), "Kısayolları düzenle"),
        el(doc, "button", { class: "rgl-gd-x", type: "button", title: "Kapat (Esc)", "aria-label": "Kapat", onclick: () => close() }, icon(doc, "close", 16))),
      el(doc, "div", { class: "rgl-gd-scroll" }, body, none));
    box.addEventListener("keydown", onKey);
    ui = { box, input, body, none, noneText, rows: collect() };
    render();
    root.append(box);
    input.focus();
  }

  function close({ restoreFocus = true } = {}) {
    if (!ui) return;
    const { box } = ui;
    ui = null;
    dropNodes([box]);
    if (restoreFocus) win.gBrowser.selectedBrowser.focus();
  }

  function onKey(e) {
    const focusables = () => [...ui.box.querySelectorAll("input, button:not(:disabled)")].filter(n => n.getClientRects().length);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (ui.input.value) {
        ui.input.value = "";
        ui.input.focus();
        render();
      } else close();
    } else if (e.key === "Enter" && e.target === ui.input) {
      e.preventDefault();
      if (ui.input.value.trim()) ui.body.querySelector("button:not(:disabled)")?.click();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const rows = [...ui.body.querySelectorAll("button:not(:disabled)")];
      const i = rows.indexOf(doc.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
      (i < 0 ? ui.input : rows[Math.min(i, rows.length - 1)])?.focus();
    } else if (e.key === "Tab" && !e.ctrlKey) {
      const f = focusables();
      const edge = e.shiftKey ? f[0] : f.at(-1);
      if (doc.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? f.at(-1) : f[0]).focus();
      }
    }
  }

  const api = { open, close, toggle: () => (ui ? close() : open()), isOpen: () => !!ui };
  Rigel.guide = api;
  d.add(() => {
    if (Rigel.guide === api) delete Rigel.guide;
  });

  // --- Tuşlar --------------------------------------------------------------------------
  // Sayfa odaktayken de tuş önce pencereye gelir; yakalama evresinde alınır, sayfaya iletilmez.
  function custom() {
    try {
      return JSON.parse(Services.prefs.getStringPref(KEYMAP_PREF, "{}")) ?? {};
    } catch {
      return {};
    }
  }
  function wants(e) {
    if (e.altKey || e.metaKey) return false;
    let combo = "";
    if (e.key === "F1" && !e.ctrlKey && !e.shiftKey) combo = "F1";
    else if (e.ctrlKey && e.shiftKey && e.code === "Digit7") combo = "Ctrl+Shift+7";
    else if (e.ctrlKey && e.key === "/") combo = "Ctrl+/";
    if (!combo) return false;
    const o = custom();
    return !Object.hasOwn(o, COMMAND) && !Object.values(o).includes(combo);
  }
  d.on(win, "keydown", e => {
    if (e.defaultPrevented || !wants(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) api.toggle();
  }, true);
  // Kılavuz açıkken sekme değişirse (Ctrl+Tab, başka uygulamadan bağlantı) sayfanın önünde kalmasın.
  d.on(win.gBrowser.tabContainer, "TabSelect", () => close({ restoreFocus: false }));

  const register = () => Rigel.commands?.register({
    id: COMMAND, label: "Kısayol kılavuzu", icon: "bolt", keys: ["Ctrl+/", "F1"], sub: "bütün kısayollar tek ekranda",
    keywords: "yardım klavye tuş kısayol help shortcuts", run: api.toggle,
  });
  register();
  d.on(win, "rigel:components-ready", register);
  d.add(() => Rigel.commands?.unregister?.(COMMAND));

  return {
    destroy() {
      close({ restoreFocus: false });
      d.run();
    },
  };
}

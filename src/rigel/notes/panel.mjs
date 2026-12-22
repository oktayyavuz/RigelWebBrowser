// Not paneli: sayfanın sağında, onu daraltarak durur. Her alanın kendi defteri, bir de "Genel" defter var.
// Liste ve düzenleyici tek sütunda yer değiştirir; veri store.sys.mjs'te, her tuşta oraya yazılır.
//
//   Rigel.notes = { open({ focus? }), close(), toggle(), isOpen(), addPage() }     rigel.notes.width  280–560
//
// "Etkin not", sayfa ve alıntıların eklendiği nottur: en son açılan. Yoksa eklenince yeni not açılır.
// Gizli pencerede elle not yazılır; sayfanın adresi, başlığı ve seçilen metni kaydedilmez.

import { el, favicon, hostOf, icon } from "../commands/ui.mjs";
import { setIcon, xul } from "../menus/common.mjs";
import { cleanUrl } from "../search/cleanurl.mjs";
import { dropNodes, placeToast, uriParts } from "../shell/common.mjs";
import { Disposer } from "../zen/util.mjs";
import {
  appendBlock, checks, continueList, fileName, GENERAL, isEmpty, isWebUrl, noteMarkdown, notebookMarkdown, noteMatches,
  quoteBlock, snippetOf, spaceKey, titleOf, toggleBoxes, toggleCheck,
} from "./model.mjs";

const BASE = "chrome://userscripts/content/";
const SHEET = BASE + "notes/notes.css";
const WIDTH = "rigel.notes.width";
const MIN_W = 280;
const MAX_W = 560;
const DEFAULT_W = 340;
const TOAST_MS = 7000;
const SVG = "http://www.w3.org/2000/svg";

const EXTRA = {
  box: '<rect x="4.5" y="4.5" width="15" height="15" rx="3.5"/><path d="M8.5 12.2l2.6 2.6 4.6-5.2"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 11v5M13.5 11v5"/>',
  move: '<path d="M4.5 18V6.5A1.5 1.5 0 0 1 6 5h12a1.5 1.5 0 0 1 1.5 1.5V18A1.5 1.5 0 0 1 18 19.5H6A1.5 1.5 0 0 1 4.5 18z"/><path d="M8.5 12h7M12.5 9l3 3-3 3"/>',
  pageAdd: '<path d="M13 4.5H7A1.5 1.5 0 0 0 5.5 6v12A1.5 1.5 0 0 0 7 19.5h10a1.5 1.5 0 0 0 1.5-1.5v-5.5"/><path d="M17.5 4v6M14.5 7h6M9 12h4M9 15.5h6"/>',
};
const parsed = new Map();
function ic(doc, name, size = 16) {
  if (!EXTRA[name]) return icon(doc, name, size);
  const svg = icon(doc, "globe", size);
  if (!parsed.has(name)) {
    parsed.set(name, [...new DOMParser().parseFromString(`<svg xmlns="${SVG}">${EXTRA[name]}</svg>`, "image/svg+xml").documentElement.childNodes]);
  }
  svg.replaceChildren(...parsed.get(name).map(n => doc.importNode(n, true)));
  return svg;
}

function when(ms) {
  const d = new Date(ms);
  const now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return d.toLocaleTimeString("tr", { hour: "2-digit", minute: "2-digit" });
  if (diff === 1) return "Dün";
  return d.toLocaleDateString("tr", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

const short = (s, n = 32) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const host = doc.getElementById("browser");
  if (!host || root.hasAttribute("taskbartab") || !win.toolbar.visible) return null;
  const Rigel = (win.Rigel ??= {});
  const d = new Disposer();
  const { Notes, TOPIC } = ChromeUtils.importESModule(BASE + "notes/store.sys.mjs");
  const isPrivate = win.PrivateBrowsingUtils?.isWindowPrivate(win) ?? false;
  const me = `w${win.docShell.outerWindowID}`;
  const toast = (t, o) => Rigel.toast?.(t, o);

  Services.prefs.getDefaultBranch("").setIntPref(WIDTH, DEFAULT_W);
  win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);

  let isOpen = false;
  let view = null; // { kind: "list" | "note", ... } çizilmiş görünümün düğümleri
  let book = ""; // gösterilen defter
  let noteId = ""; // düzenleyicideki not; "" = liste
  let query = "";
  const active = new Map(); // defter → etkin not

  // --- Defterler -----------------------------------------------------------------------
  const space = () => Rigel.spaces?.current?.() ?? null;
  const spaceBook = () => (space()?.id ? spaceKey(space().id) : GENERAL);
  function bookName(key) {
    if (key === GENERAL) return "Genel";
    const s = Rigel.spaces?.list?.().find(x => spaceKey(x.id) === key);
    return s?.name ?? Notes.notebooks().find(b => b.key === key)?.name ?? "Alan";
  }
  /** Bütün defterler: genel, açık alanlar ve alanı silinmiş ama notu duran defterler. */
  function allBooks() {
    const keys = [GENERAL, ...(Rigel.spaces?.list?.() ?? []).map(s => spaceKey(s.id))];
    for (const b of Notes.notebooks()) if (b.count && !keys.includes(b.key)) keys.push(b.key);
    return keys;
  }
  const current = () => book || (book = spaceBook());
  const activeNote = key => {
    const id = active.get(key);
    return id && Notes.keyOf(id) === key ? Notes.get(id) : null;
  };

  // --- Sayfa ---------------------------------------------------------------------------
  function pageOf(browser = win.gBrowser.selectedBrowser) {
    const url = browser?.currentURI?.spec ?? "";
    if (!isWebUrl(url)) return null;
    return { url: cleanUrl(url), title: (browser.contentTitle || "").trim() || hostOf(url) };
  }
  const PRIVATE_NOTE = "Gizli pencere: elle yazdığın not diske kaydedilir. Sayfadan adres, başlık ya da alıntı alınmaz.";

  /** Sayfa ya da alıntının gideceği not; yoksa açılır. */
  function target() {
    const key = noteId ? Notes.keyOf(noteId) ?? current() : current();
    const note = (noteId && Notes.get(noteId)) || activeNote(key) || Notes.create(key, { name: bookName(key), from: me });
    active.set(key, note.id);
    return note;
  }
  function added(text, note) {
    if (isOpen) {
      if (noteId === note.id) render();
      else openNote(note.id, { focus: false });
      toast(text);
    } else {
      actionToast(text, "Notu aç", () => {
        openNote(note.id, { focus: false });
        open({ focus: true });
      });
    }
  }

  async function addPage() {
    if (isPrivate) {
      toast("Gizli pencerede sayfa adresi nota kaydedilmez", { error: true });
      return false;
    }
    const page = pageOf();
    if (!page) {
      toast("Bu sayfa nota eklenemez", { error: true });
      return false;
    }
    await Notes.ready;
    const note = target();
    const fresh = isEmpty(note);
    const ok = Notes.addSource(note.id, page, me);
    added(ok ? (fresh ? "Sayfa yeni nota eklendi" : `Sayfa eklendi: ${short(titleOf(note))}`) : "Bu sayfa notta zaten var", note);
    return ok;
  }

  async function addQuote(selection, browser) {
    if (isPrivate) return;
    const page = pageOf(browser);
    const block = quoteBlock(selection, page);
    if (!block) return;
    await Notes.ready;
    const note = target();
    const fresh = isEmpty(note);
    Notes.setText(note.id, appendBlock(note.text, block), me);
    if (page) Notes.addSource(note.id, page, me);
    added(fresh ? "Alıntı yeni nota eklendi" : `Alıntı eklendi: ${short(titleOf(note))}`, note);
    if (view?.kind === "note") view.area.scrollTop = view.area.scrollHeight;
  }

  // --- İskelet -------------------------------------------------------------------------
  const grip = el(doc, "div", {
    class: "rgl-nt-grip", role: "separator", "aria-orientation": "vertical", "aria-label": "Not paneli genişliği",
    tabindex: "0", title: "Genişliği ayarla (çift tıkla: varsayılan)", "aria-valuemin": MIN_W, "aria-valuemax": MAX_W,
  });
  const bar = el(doc, "div", { class: "rgl-nt-bar" });
  const notice = el(doc, "p", { class: "rgl-nt-notice", hidden: true });
  const body = el(doc, "div", { class: "rgl-nt-body" });
  const panel = el(doc, "aside", { id: "rigel-notes", "aria-label": "Notlar", hidden: true }, grip, bar, notice, body);
  host.insertBefore(panel, doc.getElementById("rigel-wp-panel"));
  d.add(() => panel.remove());

  const tool = (name, title, onclick, props = {}) =>
    el(doc, "button", { class: "rgl-nt-tool", type: "button", title, "aria-label": title, onclick, ...props }, ic(doc, name, 16));

  function render() {
    if (!isOpen) return;
    const note = noteId ? Notes.get(noteId) : null;
    if (noteId && !note) noteId = "";
    notice.textContent = !Notes.readable ? "Not dosyası okunamadı. Var olan notların silinmesin diye bu oturumda diske yazılmıyor." : isPrivate ? PRIVATE_NOTE : "";
    notice.hidden = !notice.textContent;
    if (note) renderNote(note);
    else renderList();
  }

  // --- Liste ---------------------------------------------------------------------------
  function renderList() {
    const key = current();
    if (view?.kind !== "list") {
      const input = el(doc, "input", {
        type: "text", placeholder: "Bütün notlarda ara", "aria-label": "Notlarda ara", spellcheck: "false",
        oninput: () => {
          query = input.value;
          fillList();
        },
        onkeydown: e => {
          if (e.key === "Escape" && input.value) {
            e.preventDefault();
            e.stopPropagation();
            input.value = query = "";
            fillList();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            view.list.querySelector(".rgl-nt-row")?.focus();
          }
        },
      });
      input.value = query;
      const books = el(doc, "div", { class: "rgl-nt-books", role: "group", "aria-label": "Defter" });
      const list = el(doc, "div", { class: "rgl-nt-list" });
      list.addEventListener("keydown", onListKey);
      view = { kind: "list", input, books, list };
      bar.replaceChildren(
        el(doc, "span", { class: "rgl-nt-name", text: "Notlar" }),
        tool("plus", "Yeni not", () => newNote()),
        tool("dots", "Defter seçenekleri", e => openMenu(e.currentTarget, listMenu()), { "aria-haspopup": "menu" }),
        tool("close", "Notları kapat", () => close()));
      body.replaceChildren(books, el(doc, "label", { class: "rgl-nt-search" }, icon(doc, "search", 14), input), list);
    }
    const own = spaceBook();
    const tabs = [...new Set([own, GENERAL, key])];
    view.books.replaceChildren(...tabs.map(k => el(doc, "button", {
      type: "button", class: "rgl-nt-book", "aria-pressed": String(k === key), title: `${bookName(k)} defteri`,
      onclick: () => showBook(k),
    }, bookName(k))));
    const rest = allBooks().filter(k => !tabs.includes(k));
    if (rest.length) {
      view.books.append(tool("down", "Öbür defterler", e => openMenu(e.currentTarget, rest.map(k => ({
        label: bookName(k), icon: "folder", hint: String(Notes.list(k).length || ""), run: () => showBook(k),
      }))), { "aria-haspopup": "menu" }));
    }
    fillList();
  }

  function showBook(key) {
    book = key;
    query = "";
    if (view?.kind === "list") view.input.value = "";
    render();
  }

  function noteRow(note, withBook) {
    const c = checks(note.text);
    const meta = [withBook ? bookName(Notes.keyOf(note.id)) : "", when(note.updated),
      note.sources.length ? `${note.sources.length} kaynak` : "", c.total ? `${c.done}/${c.total} tamam` : ""].filter(Boolean).join(" · ");
    const on = active.get(Notes.keyOf(note.id)) === note.id;
    const snippet = snippetOf(note);
    return el(doc, "button", {
      type: "button", class: "rgl-nt-row" + (on ? " on" : ""), "data-id": note.id, "aria-current": on ? "true" : null,
      title: on ? "Etkin not: sayfa ve alıntılar buraya eklenir" : null, onclick: () => openNote(note.id),
    }, el(doc, "span", { class: "t", text: titleOf(note) }), snippet ? el(doc, "span", { class: "s", text: snippet }) : null,
      el(doc, "span", { class: "m", text: meta }));
  }

  function fillList() {
    const { list } = view;
    if (query.trim()) {
      const hits = allBooks().flatMap(k => Notes.list(k)).filter(n => noteMatches(n, query)).sort((a, b) => b.updated - a.updated);
      list.replaceChildren(...(hits.length ? hits.map(n => noteRow(n, true)) : [el(doc, "p", { class: "rgl-nt-none", role: "status", text: `“${short(query.trim(), 40)}” hiçbir notta geçmiyor.` })]));
      return;
    }
    const notes = Notes.list(current());
    list.replaceChildren(...(notes.length ? notes.map(n => noteRow(n, false)) : [emptyState()]));
  }

  function emptyState() {
    const page = isPrivate ? null : pageOf();
    const btn = (name, text, fn, primary) => el(doc, "button", { type: "button", class: "rgl-nt-btn" + (primary ? " primary" : ""), onclick: fn }, ic(doc, name, 15), el(doc, "span", { text }));
    return el(doc, "div", { class: "rgl-nt-empty" },
      el(doc, "h3", { text: current() === GENERAL ? "Genel defterde not yok" : `${bookName(current())} defterinde not yok` }),
      el(doc, "p", { text: isPrivate ? "Yazdığın not, gizli pencere kapanınca da kalır." : "Araştırırken sayfaları kaynak olarak biriktir. Sayfada seçtiğin metni de sağ tıklayıp alıntı olarak ekleyebilirsin." }),
      page ? btn("pageAdd", `${short(uriParts(win.gBrowser.selectedBrowser.currentURI).host, 26)} ile başla`, addPage, true) : null,
      btn("plus", "Boş not aç", () => newNote(), !page));
  }

  function onListKey(e) {
    const row = e.target.closest(".rgl-nt-row");
    if (!row) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
      (next ?? (e.key === "ArrowUp" ? view.input : null))?.focus();
    } else if (e.key === "Delete") {
      e.preventDefault();
      const near = row.nextElementSibling ?? row.previousElementSibling;
      const id = near?.dataset.id;
      removeNote(row.dataset.id);
      (view.list.querySelector(`[data-id="${id}"]`) ?? view.input).focus();
    }
  }

  // --- Düzenleyici ---------------------------------------------------------------------
  function renderNote(note) {
    if (view?.kind !== "note" || view.id !== note.id) {
      const area = el(doc, "textarea", {
        class: "rgl-nt-area", "aria-label": "Not metni", placeholder: "Yaz… İlk satır notun adı olur.",
        oninput: () => {
          Notes.setText(note.id, area.value, me);
          syncNote();
        },
        onkeydown: onAreaKey,
        onclick: () => {
          if (area.selectionStart !== area.selectionEnd) return;
          edit(toggleCheck(area.value, area.selectionStart, { inBox: true }), true);
        },
      });
      area.value = note.text;
      const name = el(doc, "span", { class: "rgl-nt-name" });
      const done = el(doc, "span", { class: "rgl-nt-done" });
      const sources = el(doc, "div", { class: "rgl-nt-sources" });
      view = { kind: "note", id: note.id, area, name, done, sources };
      bar.replaceChildren(
        tool("back", "Not listesine dön", () => backToList()), name,
        tool("dots", "Not seçenekleri", e => openMenu(e.currentTarget, noteMenu()), { "aria-haspopup": "menu" }),
        tool("close", "Notları kapat", () => close()));
      body.replaceChildren(area,
        el(doc, "div", { class: "rgl-nt-strip" },
          el(doc, "button", { type: "button", class: "rgl-nt-act", title: "Satırı onay kutusuna çevir (Ctrl+Enter kutuyu işaretler)", onclick: () => edit(toggleBoxes(area.value, area.selectionStart, area.selectionEnd)) },
            ic(doc, "box", 15), "Onay kutusu"), done),
        sources);
    } else if (view.area.value !== note.text) {
      const { selectionStart: a, selectionEnd: b, scrollTop } = view.area;
      view.area.value = note.text;
      view.area.setSelectionRange(Math.min(a, note.text.length), Math.min(b, note.text.length));
      view.area.scrollTop = scrollTop;
    }
    syncNote();
    renderSources(note);
  }

  function syncNote() {
    const note = Notes.get(view.id);
    if (!note) return;
    view.name.textContent = view.name.title = titleOf(note);
    const c = checks(note.text);
    view.done.textContent = c.total ? `${c.done}/${c.total} tamam` : "";
  }

  function renderSources(note) {
    const add = isPrivate ? null : el(doc, "button", { type: "button", class: "rgl-nt-act", title: "Açık sayfanın başlığını ve adresini bu nota ekle", onclick: () => addPage() }, ic(doc, "pageAdd", 15), "Sayfayı ekle");
    const rows = note.sources.map(s => {
      const label = s.title || s.url;
      return el(doc, "div", { class: "rgl-nt-src", role: "listitem" },
        el(doc, "a", {
          href: s.url, title: `${label}\n${s.url}`, draggable: "false",
          onclick: e => {
            e.preventDefault();
            openSource(s.url, e.ctrlKey || e.metaKey);
          },
          onauxclick: e => {
            if (e.button !== 1) return;
            e.preventDefault();
            openSource(s.url, true);
          },
        }, favicon(doc, { url: s.url }, 16), el(doc, "span", { class: "t", text: label }), el(doc, "span", { class: "h", text: hostOf(s.url) })),
        el(doc, "button", { type: "button", class: "rgl-nt-tool x", title: "Kaynağı çıkar", "aria-label": `${label} kaynağını çıkar`, onclick: () => Notes.removeSource(note.id, s.url) }, icon(doc, "close", 13)));
    });
    view.sources.replaceChildren(
      el(doc, "div", { class: "rgl-nt-shead" }, el(doc, "h3", { text: "Kaynaklar" }), rows.length ? el(doc, "span", { class: "n", text: String(rows.length) }) : null, add),
      rows.length ? el(doc, "div", { class: "rgl-nt-slist", role: "list" }, ...rows)
        : el(doc, "p", { text: isPrivate ? "Gizli pencerede kaynak eklenmez." : "Eklediğin sayfalar burada durur, tıklayınca açılır." }));
  }

  function openSource(url, background) {
    const same = win.gBrowser.visibleTabs.find(t => t.linkedBrowser?.currentURI?.spec === url);
    if (same && !background) win.gBrowser.selectedTab = same;
    else win.openWebLinkIn(url, "tab", { inBackground: background });
  }

  /** Metin değişikliğini geri alma geçmişini bozmadan uygular. keep: imleç yerinde kalır. */
  function edit(change, keep = false) {
    if (!change) return false;
    const { area } = view;
    const at = area.selectionStart;
    area.focus();
    area.setSelectionRange(change.from, change.to);
    const ok = change.insert ? doc.execCommand("insertText", false, change.insert) : change.from === change.to || doc.execCommand("delete");
    if (!ok) {
      area.setRangeText(change.insert, change.from, change.to, "end");
      area.dispatchEvent(new win.Event("input", { bubbles: true }));
    }
    if (keep) area.setSelectionRange(at, at);
    return true;
  }

  function onAreaKey(e) {
    const { area } = view;
    if (e.key !== "Enter" || e.isComposing || e.altKey || e.shiftKey) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      edit(toggleCheck(area.value, area.selectionStart), true);
    } else if (area.selectionStart === area.selectionEnd && edit(continueList(area.value, area.selectionStart))) {
      e.preventDefault();
    }
  }

  // --- Gezinme -------------------------------------------------------------------------
  function leave() {
    const id = noteId;
    noteId = "";
    if (id) Notes.prune(id, me);
  }
  function openNote(id, { focus = true } = {}) {
    if (noteId !== id) leave();
    const key = Notes.keyOf(id);
    if (!key) return;
    noteId = id;
    book = key;
    active.set(key, id);
    render();
    if (focus && isOpen) view.area.focus();
  }
  function newNote() {
    const key = current();
    openNote(Notes.create(key, { name: bookName(key), from: me }).id);
  }
  function backToList() {
    const id = noteId;
    leave();
    render();
    (view.list.querySelector(`[data-id="${id}"]`) ?? view.input).focus();
  }

  function removeNote(id) {
    const note = Notes.get(id);
    if (!note) return;
    const title = titleOf(note);
    const wasOpen = noteId === id;
    if (wasOpen) noteId = "";
    const gone = Notes.remove(id, me);
    render();
    actionToast(`Silindi: ${short(title)}`, "Geri al", () => {
      Notes.restore(gone, me);
      if (wasOpen) openNote(id);
      else render();
    });
  }

  // --- Dışa aktarma --------------------------------------------------------------------
  function copy(text, done) {
    Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
    toast(done);
  }
  async function save(name, text) {
    const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    fp.init(win.browsingContext, "Markdown olarak kaydet", Ci.nsIFilePicker.modeSave);
    fp.appendFilter("Markdown (*.md)", "*.md");
    fp.appendFilters(Ci.nsIFilePicker.filterAll);
    fp.defaultString = name;
    fp.defaultExtension = "md";
    const rv = await new Promise(ok => fp.open(ok));
    if (rv === Ci.nsIFilePicker.returnCancel) return;
    try {
      await IOUtils.writeUTF8(fp.file.path, text);
      toast(`Kaydedildi: ${fp.file.leafName}`, { error: false });
    } catch (e) {
      dump(`[rigel] not dışa aktarılamadı: ${e}\n`);
      toast("Dosya kaydedilemedi", { error: true });
    }
  }

  function listMenu() {
    const key = current();
    const notes = Notes.list(key);
    const md = () => notebookMarkdown(bookName(key), notes);
    return [
      { label: "Yeni not", icon: "plus", run: newNote },
      { label: "Defteri Markdown kaydet…", icon: "download", off: !notes.length, run: () => save(fileName(bookName(key)), md()) },
      { label: "Defteri kopyala", icon: "copy", off: !notes.length, run: () => copy(md(), "Defter kopyalandı") },
    ];
  }
  function noteMenu() {
    const note = Notes.get(noteId);
    const key = Notes.keyOf(noteId);
    const to = [...new Set([spaceBook(), GENERAL])].filter(k => k !== key);
    return [
      { label: "Yeni not", icon: "plus", run: newNote },
      { label: "Markdown kaydet…", icon: "download", run: () => save(fileName(titleOf(note)), noteMarkdown(note)) },
      { label: "Markdown kopyala", icon: "copy", run: () => copy(noteMarkdown(note), "Not kopyalandı") },
      ...to.map(k => ({
        label: `${short(bookName(k), 18)} defterine taşı`, icon: "move", run: () => {
          Notes.move(note.id, k, bookName(k), me);
          active.delete(key);
          openNote(note.id);
          toast(`${bookName(k)} defterine taşındı`);
        },
      })),
      { label: "Notu sil", icon: "trash", danger: true, run: () => removeNote(note.id) },
    ];
  }

  // --- Menü ve bildirim ----------------------------------------------------------------
  let menu = null; // { box, off }
  function closeMenu({ focus = false } = {}) {
    if (!menu) return;
    const { box, off, anchor } = menu;
    menu = null;
    off.run();
    dropNodes([box]);
    anchor.removeAttribute("aria-expanded");
    if (focus) anchor.focus();
  }
  function openMenu(anchor, items) {
    const again = menu?.anchor === anchor;
    closeMenu();
    if (again) return;
    const box = el(doc, "div", { class: "rgl-menu rgl-nt-menu", role: "menu" });
    for (const it of items) {
      if (it.danger) box.append(el(doc, "span", { class: "sep" }));
      const b = el(doc, "button", {
        type: "button", role: "menuitem", class: it.danger ? "danger" : "", onclick: () => {
          closeMenu();
          it.run();
        },
      }, ic(doc, it.icon, 15), el(doc, "span", { class: "l", text: it.label }), it.hint ? el(doc, "kbd", { text: it.hint }) : null);
      b.disabled = !!it.off;
      box.append(b);
    }
    const off = new Disposer();
    menu = { box, off, anchor };
    anchor.setAttribute("aria-expanded", "true");
    root.append(box);
    const a = anchor.getBoundingClientRect();
    const w = box.offsetWidth;
    box.style.left = Math.max(6, Math.min(a.right - w, win.innerWidth - w - 6)) + "px";
    box.style.top = Math.min(a.bottom + 4, win.innerHeight - box.offsetHeight - 6) + "px";
    const buttons = [...box.querySelectorAll("button:not(:disabled)")];
    buttons[0]?.focus();
    off.on(win, "mousedown", e => {
      if (!box.contains(e.target) && !anchor.contains(e.target)) closeMenu();
    }, true);
    off.on(win, "deactivate", () => closeMenu());
    off.on(box, "keydown", e => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) buttons.at((buttons.indexOf(doc.activeElement) + step) % buttons.length)?.focus();
      else if (e.key === "Escape" || e.key === "Tab") closeMenu({ focus: true });
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }

  let toastEl = null;
  let toastTimer = 0;
  function dropToast() {
    win.clearTimeout(toastTimer);
    if (toastEl) dropNodes([toastEl]);
    toastEl = null;
  }
  function actionToast(text, label, run) {
    dropToast();
    dropNodes([doc.getElementById("rigel-toast")]);
    placeToast(win);
    toastEl = el(doc, "div", { id: "rigel-toast", class: "rigel-dup-toast rgl-nt-toast", role: "status" }, icon(doc, "check", 14), el(doc, "span", { text }),
      el(doc, "button", {
        type: "button", class: "rigel-toast-act", onclick: () => {
          dropToast();
          run();
        },
      }, label));
    root.append(toastEl);
    toastTimer = win.setTimeout(dropToast, TOAST_MS);
  }

  // --- Genişlik ------------------------------------------------------------------------
  const readWidth = () => Services.prefs.getIntPref(WIDTH, DEFAULT_W);
  const clampW = w => Math.round(Math.max(MIN_W, Math.min(MAX_W, w)));
  function applyWidth(w = readWidth()) {
    panel.style.width = clampW(w) + "px";
    grip.setAttribute("aria-valuenow", String(clampW(w)));
  }
  applyWidth();
  d.pref(WIDTH, () => applyWidth());
  const saveWidth = w => Services.prefs.setIntPref(WIDTH, clampW(w));
  grip.addEventListener("dblclick", () => saveWidth(DEFAULT_W));
  grip.addEventListener("keydown", e => {
    const delta = { ArrowLeft: 20, ArrowRight: -20 }[e.key];
    if (!delta) return;
    e.preventDefault();
    saveWidth(readWidth() + delta);
  });
  grip.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {}
    const startX = e.clientX;
    const startW = panel.getBoundingClientRect().width;
    let w = startW;
    panel.setAttribute("data-resizing", "");
    const move = ev => applyWidth((w = startW + startX - ev.clientX));
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      panel.removeAttribute("data-resizing");
      if (w !== startW) saveWidth(w);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });

  // --- Açma / kapama -------------------------------------------------------------------
  function open({ focus = false } = {}) {
    if (!isOpen) {
      isOpen = true;
      panel.hidden = false;
      root.setAttribute("rigel-notes-open", "");
      if (!noteId) {
        const note = activeNote(current());
        if (note) noteId = note.id;
      }
      Notes.ready.then(() => {
        render();
        if (focus && isOpen) (view.area ?? view.input).focus();
      });
    } else if (focus) (view?.area ?? view?.input)?.focus();
    return true;
  }
  function close() {
    if (!isOpen) return;
    const inside = panel.contains(doc.activeElement);
    closeMenu();
    leave();
    isOpen = false;
    view = null;
    panel.hidden = true;
    bar.replaceChildren();
    body.replaceChildren();
    root.removeAttribute("rigel-notes-open");
    if (inside) win.gBrowser.selectedBrowser.focus();
  }
  const toggle = () => (isOpen ? close() : open({ focus: true }));

  panel.addEventListener("keydown", e => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    win.gBrowser.selectedBrowser.focus();
  });

  // --- Dışarıdan gelen değişiklikler ---------------------------------------------------
  const onStore = {
    observe(_s, _t, json) {
      const c = JSON.parse(json);
      if (c.kind === "error") {
        if (Services.wm.getMostRecentWindow("navigator:browser") === win) toast("Notlar diske kaydedilemedi", { error: true });
        return;
      }
      if (!isOpen || (c.from === me && c.kind !== "sources")) return;
      if (noteId && c.id !== noteId) return;
      render();
    },
  };
  Services.obs.addObserver(onStore, TOPIC);
  d.add(() => Services.obs.removeObserver(onStore, TOPIC));

  // Alan değişince o alanın defterine geçilir; Genel defterdeyken yerinde kalır.
  let lastSpace = spaceBook();
  const mo = new win.MutationObserver(() => {
    const next = spaceBook();
    if (next === lastSpace) return;
    const follow = book === lastSpace;
    lastSpace = next;
    if (!follow) {
      if (view?.kind === "list") render();
      return;
    }
    leave();
    book = next;
    const note = activeNote(next);
    if (note) noteId = note.id;
    render();
  });
  mo.observe(root, { attributes: true, attributeFilter: ["data-rigel-space"] });
  d.add(() => mo.disconnect());
  d.pref("rigel.spaces", () => {
    for (const s of Rigel.spaces?.list?.() ?? []) Notes.rename(spaceKey(s.id), s.name);
    if (view?.kind === "list") render();
  });
  // Boş defterdeki "… ile başla" düğmesi açık sayfayı izler.
  const refreshEmpty = () => {
    if (isOpen && view?.kind === "list" && !query && view.list.querySelector(".rgl-nt-empty")) fillList();
  };
  d.on(win.gBrowser.tabContainer, "TabSelect", refreshEmpty);
  const progress = { onLocationChange: (_b, wp) => wp.isTopLevel && refreshEmpty() };
  win.gBrowser.addTabsProgressListener(progress);
  d.add(() => win.gBrowser.removeTabsProgressListener(progress));

  // --- Sağ tık: seçimi nota ekle ---------------------------------------------------------
  const ctx = doc.getElementById("contentAreaContextMenu");
  if (ctx) {
    const item = xul(doc, "menuitem", { id: "rigel-ctx-note", label: "Seçimi nota ekle" });
    setIcon(item, "note");
    item.hidden = true;
    const selected = () => {
      const cm = win.gContextMenu;
      return cm?.isContentSelected || cm?.isTextSelected ? (cm.selectionInfo?.fullText ?? cm.selectedText ?? "").trim() : "";
    };
    item.addEventListener("command", () => addQuote(selected(), win.gContextMenu?.browser));
    const place = () => {
      const anchor = doc.getElementById("rigel-ctx-search") ?? doc.getElementById("context-selectall");
      if (anchor && item.nextSibling !== anchor) anchor.before(item);
      else if (!anchor && !item.isConnected) ctx.append(item);
    };
    place();
    d.on(win, "rigel:menus-ready", place);
    d.on(ctx, "popupshowing", e => {
      if (e.target === ctx) item.hidden = isPrivate || !selected(); // gizli gezintide görülen metin diske yazılmaz
    });
    d.add(() => item.remove());
  }

  // --- API ve komutlar -------------------------------------------------------------------
  const api = { open, close, toggle, isOpen: () => isOpen, addPage };
  Rigel.notes = api;
  const specs = [
    { id: "notes.toggle", label: () => (isOpen ? "Notları kapat" : "Notları aç"), icon: "edit", keys: ["Ctrl+Alt+N"], bind: true,
      sub: "sayfanın yanında not al", keywords: "not notlar defter araştırma kaynak", run: toggle },
    { id: "notes.addPage", label: "Sayfayı nota ekle", icon: "link", sub: "başlık ve adres kaynak olur", keywords: "not kaynak araştırma ekle",
      when: () => !isPrivate && !!pageOf(), run: addPage },
    { id: "notes.new", label: "Yeni not", icon: "plus", keywords: "not defter yaz", run: async () => {
      open();
      await Notes.ready;
      newNote();
    } },
  ];
  const register = () => {
    if (Rigel.commands) for (const s of specs) Rigel.commands.register(s);
  };
  register();
  d.on(win, "rigel:components-ready", register);
  d.add(() => specs.forEach(s => Rigel.commands?.unregister?.(s.id)));

  return {
    destroy() {
      leave();
      closeMenu();
      dropToast();
      d.run();
      if (Rigel.notes === api) delete Rigel.notes;
    },
  };
}

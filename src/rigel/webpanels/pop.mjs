// Küçük liste kartı: oturum yöneticisi ve "sonra oku" listesi için ortak. Palet görünümünde, Esc ya da dışarı
// tıklayınca kapanır. Aynı anda tek kart açılır.
//
//   openPop(win, { id, title, items: () => [{ id, title, sub, url, icon, run, actions: [{ title, icon, run, danger }] }],
//                  empty, footer: [{ label, icon, run }] })  → { close, refresh }

import { el, icon, favicon } from "../commands/ui.mjs";

const SHEET = "chrome://userscripts/content/webpanels/pop.css";
const open = new WeakMap();

export function openPop(win, spec) {
  const doc = win.document;
  open.get(win)?.close();
  if (!doc.documentElement.hasAttribute("rigel-pop-css")) {
    win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);
    doc.documentElement.setAttribute("rigel-pop-css", "");
  }
  const list = el(doc, "div", { class: "rgl-pop-list", role: "list" });
  const count = el(doc, "span", { class: "rgl-pop-count" });
  const foot = el(doc, "footer", {});
  const card = el(doc, "div", { class: "rgl-pop-card", role: "dialog", "aria-label": spec.title, tabindex: "-1" },
    el(doc, "header", {}, el(doc, "h2", { text: spec.title }), count,
      el(doc, "button", { class: "rgl-pop-x", title: "Kapat", "aria-label": "Kapat", onclick: () => close() }, icon(doc, "close", 15))),
    list, foot);
  const root = el(doc, "div", { id: "rigel-pop", "data-pop": spec.id ?? "" }, card);
  let closed = false;

  async function refresh() {
    if (closed) return;
    let items = [];
    try {
      items = (await spec.items()) ?? [];
    } catch (e) {
      dump(`[rigel] liste kurulamadı: ${e}\n`);
    }
    if (closed) return;
    count.textContent = items.length ? String(items.length) : "";
    list.replaceChildren();
    if (!items.length) list.append(el(doc, "p", { class: "rgl-pop-empty", text: spec.empty ?? "Boş" }));
    for (const it of items) {
      const acts = (it.actions ?? []).map(a => el(doc, "button", {
        class: "rgl-pop-act" + (a.danger ? " danger" : ""), title: a.title, "aria-label": a.title,
        onclick: async ev => {
          ev.stopPropagation();
          await a.run?.(it);
          refresh();
        },
      }, a.label ? el(doc, "span", { text: a.label }) : icon(doc, a.icon ?? "arrow", 15)));
      const main = el(doc, "button", {
        class: "rgl-pop-main", title: it.url ?? it.title,
        onclick: async () => {
          if (!it.run) return;
          close();
          await it.run(it);
        },
      }, it.icon === null ? null : favicon(doc, { url: it.url, image: it.image }, 18),
      el(doc, "span", { class: "rgl-pop-txt" },
        el(doc, "span", { class: "rgl-pop-t", text: it.title }),
        it.sub ? el(doc, "span", { class: "rgl-pop-s", text: it.sub }) : null));
      list.append(el(doc, "div", { class: "rgl-pop-row", role: "listitem" }, main, el(doc, "span", { class: "rgl-pop-acts" }, ...acts)));
    }
  }

  foot.hidden = !(spec.footer ?? []).length;
  for (const f of spec.footer ?? []) {
    foot.append(el(doc, "button", {
      onclick: async () => {
        await f.run?.();
        refresh();
      },
    }, f.icon ? icon(doc, f.icon, 15) : null, el(doc, "span", { text: f.label })));
  }

  const onKey = e => {
    if (e.key === "Escape" && !doc.getElementById("rigel-dialog")) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  function close() {
    if (closed) return;
    closed = true;
    doc.removeEventListener("keydown", onKey, true);
    root.remove();
    if (open.get(win) === handle) open.delete(win);
    spec.onClose?.();
  }
  root.addEventListener("mousedown", e => {
    if (e.target === root) close();
  });
  doc.addEventListener("keydown", onKey, true);
  doc.documentElement.append(root);
  const handle = { close, refresh };
  open.set(win, handle);
  refresh().then(() => card.focus());
  return handle;
}

export const closePop = win => open.get(win)?.close();

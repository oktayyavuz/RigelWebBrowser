// Sekme üstüne gelince küçük önizleme kartı (Ada): başlık, alan adı, durum satırları, varsa sayfa küçük resmi.
// 400 ms bekler; sekmeden sekmeye geçerken kart yerinde güncellenir (titreme yok). Kaydırma, sürükleme, tıklama,
// sekme değişimi ve pencere odağı kaybında kapanır. Küçük resim yalnız arka plandaki, uyanık sekmeler için ve
// PageThumbs'in kendi küçük çekimiyle alınır (seçili sekme zaten ekranda); sonuç 30 sn önbelleğe girer.

import { el, favicon, tabLabel, tabUri, uriParts } from "./common.mjs";
import { shownHost } from "./urlsimple.mjs";

const DELAY = 400;
const GRACE = 90;
const THUMB_W = 240;
const THUMB_H = 120;
const THUMB_TTL = 30000;

export function createHoverCard(win, d, { anchorBottom, lines }) {
  const doc = win.document;
  const root = doc.documentElement;
  const thumbs = new WeakMap();
  let card = null;
  let showTimer = 0;
  let hideTimer = 0;
  let current = null; // { node, tab }
  let token = 0;

  const canThumb = tab =>
    !tab.selected && !tab.hasAttribute("pending") && !tab.hasAttribute("discarded") && !!tab.linkedBrowser?.browsingContext &&
    /^(https?|file|data):/.test(tabUri(tab)?.spec ?? "") && !!win.PageThumbs?.captureTabPreviewThumbnail;

  function fill(tab, thumbBox) {
    const parts = uriParts(tabUri(tab));
    const kids = [
      el(doc, "div", { class: "hc-head" },
        favicon(doc, tab, 16),
        el(doc, "span", { class: "hc-title", text: tabLabel(tab) })),
    ];
    if (parts.host) kids.push(el(doc, "div", { class: "hc-host", text: shownHost(tabUri(tab), parts.host) }));
    for (const line of lines(tab)) kids.push(el(doc, "div", { class: "hc-line", text: line }));
    if (thumbBox) kids.push(thumbBox);
    card.replaceChildren(...kids);
  }

  function place(node) {
    const nr = node.getBoundingClientRect();
    const w = card.offsetWidth;
    const left = Math.max(8, Math.min(nr.left + nr.width / 2 - w / 2, win.innerWidth - w - 8));
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(anchorBottom() + 6)}px`;
    card.style.setProperty("--hc-arrow", `${Math.round(nr.left + nr.width / 2 - left)}px`);
  }

  function show(node, tab) {
    if (!tab || !node.isConnected || tab.closing) return hide();
    const my = ++token;
    if (!card) {
      card = el(doc, "div", { class: "rigel-hovercard", role: "tooltip" });
      root.append(card);
    }
    let box = null;
    const cached = thumbs.get(tab);
    const fresh = cached && Date.now() - cached.at < THUMB_TTL;
    if (fresh && cached.canvas) {
      box = el(doc, "div", { class: "hc-thumb" }, cached.canvas);
    } else if (!fresh && canThumb(tab)) {
      box = el(doc, "div", { class: "hc-thumb loading" });
    }
    fill(tab, box);
    place(node);
    if (box && !fresh) capture(tab, box, my, node);
  }

  async function capture(tab, box, my, node) {
    let ok = false;
    const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = THUMB_W * Math.max(1, win.devicePixelRatio);
    canvas.height = THUMB_H * Math.max(1, win.devicePixelRatio);
    try {
      ok = await win.PageThumbs.captureTabPreviewThumbnail(tab.linkedBrowser, canvas);
    } catch {}
    thumbs.set(tab, { at: Date.now(), canvas: ok ? canvas : null });
    if (my !== token || !card || !box.isConnected) return;
    if (ok) {
      box.classList.remove("loading");
      box.replaceChildren(canvas);
    } else {
      box.remove();
    }
    place(node);
  }

  function hide() {
    win.clearTimeout(showTimer);
    win.clearTimeout(hideTimer);
    showTimer = hideTimer = 0;
    current = null;
    token++;
    card?.remove();
    card = null;
  }

  /** Düğümün üstüne gelindi: kart açıksa hemen değişir, değilse 400 ms sonra çıkar. */
  function enter(node, tab) {
    win.clearTimeout(hideTimer);
    hideTimer = 0;
    if (current?.node === node) return;
    current = { node, tab };
    win.clearTimeout(showTimer);
    if (card) show(node, tab);
    else showTimer = win.setTimeout(() => current?.node === node && show(node, tab), DELAY);
  }

  function leave(node) {
    if (current?.node !== node) return;
    win.clearTimeout(showTimer);
    hideTimer = win.setTimeout(hide, GRACE);
  }

  for (const ev of ["mousedown", "dragstart", "wheel", "TabSelect", "TabClose", "blur"]) {
    d.on(ev === "TabSelect" || ev === "TabClose" ? win.gBrowser.tabContainer : win, ev, hide, true);
  }
  d.add(hide);

  return { enter, leave, hide, visible: () => !!card };
}

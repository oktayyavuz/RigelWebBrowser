// Akıllı ada parçalarının ortak yardımcıları: ek ikonlar, yüzen panel iskeleti, kısa bildirim.

import { ICONS, el, icon, reducedMotion } from "../shell/common.mjs";

export { el, icon, reducedMotion };

// Ortak ikon kümesinde olmayanlar (yalnız ekler, var olanı ezmez).
const EXTRA = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 6v12M15.5 6v12" stroke-width="2.6"/>',
  next: '<path d="M6 6l8 6-8 6z" fill="currentColor"/><path d="M18 6v12"/>',
  prev: '<path d="M18 6l-8 6 8 6z" fill="currentColor"/><path d="M6 6v12"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  reader: '<path d="M12 6.5C10 5 7.5 4.5 4.5 4.5v13c3 0 5.5.5 7.5 2 2-1.5 4.5-2 7.5-2v-13c-3 0-5.5.5-7.5 2zM12 6.5v13"/>',
  translate: '<path d="M4 5.5h9M8.5 3.5v2M6 5.5c0 4 2.5 7 6 8M11 5.5c0 3.5-2.5 6.5-6.5 8"/><path d="M13 20.5l4-9 4 9M14.4 17.5h5.2"/>',
  pip: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><rect x="12" y="11.5" width="6" height="5" rx="1" fill="currentColor"/>',
  capture: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12" cy="12" r="3"/>',
  lockOpen: '<rect x="5.5" y="11" width="13" height="9" rx="2"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 6.8-1.2"/>',
  warn: '<path d="M12 4.5l8.5 15h-17z"/><path d="M12 10v4M12 16.8v.2"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  trash: '<path d="M5 7h14M9.5 7V5h5v2M7 7l1 12.5h8L17 7"/>',
  external: '<path d="M13 5.5h5.5V11M18.5 5.5L10.5 13.5M17 14v3.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2H10"/>',
  media: '<path d="M9 17.5V6.5l10-2v11"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  shield: '<path d="M12 4l7 2.5V12c0 4-3 7-7 8.5C8 19 5 16 5 12V6.5z"/>',
};
for (const [k, v] of Object.entries(EXTRA)) ICONS[k] ??= v;

/** Kısa bildirim: Rigel'in kendi toast'u varsa o. */
export function say(win, text, error = false) {
  try {
    if (win.Rigel?.toast) return win.Rigel.toast(text, { error });
  } catch {}
  win.dump(`[rigel] ${text}\n`);
}

/**
 * Yüzen panel iskeleti. Panel kök öğeye eklenir (position: fixed), odak panele verilir;
 * odak dışarı çıkınca (içeriğe tıklama, başka düğme), Esc ile ya da sekme değişince kapanır.
 * `open()` panelin düğümünü döndürür; `close()` kapatır; `onClose` her kapanışta çağrılır.
 */
export function createPopover(win, d, { cls, onClose } = {}) {
  const doc = win.document;
  let node = null;
  let closedAt = 0;
  let anchorEl = null;

  const close = () => {
    if (!node) return;
    const n = node;
    node = null;
    closedAt = Date.now();
    n.remove();
    try { onClose?.(); } catch (e) { win.console.error(e); }
  };

  const place = (anchor, { align = "start", width } = {}) => {
    if (!node) return;
    const r = anchor.getBoundingClientRect();
    const w = width ?? node.offsetWidth;
    let left = align === "end" ? r.right - w : align === "center" ? r.left + r.width / 2 - w / 2 : r.left;
    left = Math.max(8, Math.min(left, win.innerWidth - w - 8));
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(r.bottom + 6)}px`;
    node.style.setProperty("--pop-arrow", `${Math.round(r.left + r.width / 2 - left)}px`);
    node.style.maxHeight = `${Math.max(160, win.innerHeight - r.bottom - 20)}px`;
  };

  const open = (anchor, opts = {}) => {
    close();
    anchorEl = anchor;
    node = el(doc, "div", { class: `rigel-pop ${cls ?? ""}`, tabindex: "-1" });
    doc.documentElement.append(node);
    node.addEventListener("focusout", () => {
      win.setTimeout(() => {
        if (!node) return;
        const a = doc.activeElement;
        if (a && (node.contains(a) || a === node)) return;
        close();
      }, 0);
    });
    node.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    });
    return node;
  };

  /** Doldurulduktan sonra konumlar ve odaklar. */
  const show = (anchor, opts) => {
    place(anchor, opts);
    node?.focus({ preventScroll: true });
  };

  // Yan etkenler: sekme değişince, pencere boyutu değişince kapat.
  d.on(win.gBrowser.tabContainer, "TabSelect", close);
  d.on(win, "resize", close);
  d.on(win, "blur", () => win.setTimeout(() => { if (node && !win.document.hasFocus()) close(); }, 50));
  d.add(close);

  return {
    open, show, place, close,
    get node() { return node; },
    get anchor() { return anchorEl; },
    isOpen: () => !!node,
    /** Aynı düğmeyle kapatıp aynı tıklamada yeniden açmamak için. */
    justClosed: () => Date.now() - closedAt < 250,
  };
}

/** Alan adından okunur kısa ad ve köken. */
export function webOrigin(browser) {
  try {
    const p = browser?.contentPrincipal;
    if (p && /^https?$/.test(p.scheme)) return p.originNoSuffix;
  } catch {}
  return "";
}

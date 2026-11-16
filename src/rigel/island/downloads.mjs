// Adada indirme halkası: etkin indirmeler varken ilerleme halkası görünür, tıklayınca indirme çekmecesi açılır.
// Biten indirme kısa süre onay işaretiyle kalır. Firefox'un indirme listesi (Downloads.getList) izlenir.

import { el, icon } from "./util.mjs";

const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
const SVG = "http://www.w3.org/2000/svg";
const R = 8;
const CIRC = 2 * Math.PI * R;
const DONE_MS = 4500;

const fmt = n => {
  if (!(n >= 0)) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString("tr", { maximumFractionDigits: v < 10 && i ? 1 : 0 })} ${u[i]}`;
};

export function createDownloads(win, d, { priv }) {
  const doc = win.document;
  const ring = doc.createElementNS(SVG, "svg");
  ring.setAttribute("viewBox", "0 0 20 20");
  ring.setAttribute("width", "20");
  ring.setAttribute("height", "20");
  ring.classList.add("ring");
  const track = doc.createElementNS(SVG, "circle");
  const arc = doc.createElementNS(SVG, "circle");
  for (const [c, cls] of [[track, "track"], [arc, "arc"]]) {
    c.setAttribute("cx", "10");
    c.setAttribute("cy", "10");
    c.setAttribute("r", String(R));
    c.setAttribute("fill", "none");
    c.setAttribute("stroke-width", "2");
    c.classList.add(cls);
    ring.append(c);
  }
  arc.setAttribute("stroke-dasharray", `${CIRC} ${CIRC}`);
  arc.setAttribute("stroke-linecap", "round");

  const done = icon(doc, "check", 12);
  done.classList.add("done");
  const arrow = icon(doc, "download", 10);
  arrow.classList.add("dl");
  const node = el(doc, "button", {
    class: "rigel-dl", hidden: true, "aria-label": "İndirmeler",
    onmousedown: e => e.stopPropagation(),
    onclick: e => {
      e.stopPropagation();
      if (win.Rigel?.drawers?.toggle) win.Rigel.drawers.toggle("downloads");
      else win.DownloadsPanel?.showPanel?.();
    },
  }, ring, arrow, done);

  const all = new Set();
  let list = null;
  let doneTimer = 0;
  let lastDoneAt = 0;
  let raf = 0;
  let alive = true;

  const state = () => {
    let active = 0;
    let cur = 0;
    let tot = 0;
    let known = 0;
    for (const dl of all) {
      if (dl.stopped || dl.error || dl.succeeded || dl.canceled) continue;
      active++;
      if (dl.hasProgress && dl.totalBytes > 0) {
        known++;
        cur += dl.currentBytes;
        tot += dl.totalBytes;
      }
    }
    return { active, cur, tot, known };
  };

  const render = () => {
    raf = 0;
    if (!alive) return;
    const s = state();
    if (s.active) {
      node.hidden = false;
      node.classList.remove("finished");
      const frac = s.known ? Math.min(1, s.cur / s.tot) : 0;
      node.classList.toggle("indet", !s.known);
      arc.setAttribute("stroke-dashoffset", String(CIRC * (1 - (s.known ? frac : 0.28))));
      const pct = s.known ? ` · %${Math.round(frac * 100)}` : "";
      const sz = s.known ? ` (${fmt(s.cur)} / ${fmt(s.tot)})` : "";
      node.title = `${s.active} dosya iniyor${pct}${sz}\nTıkla: indirmeler`;
      node.dataset.pct = s.known ? String(Math.round(frac * 100)) : "";
    } else if (Date.now() - lastDoneAt < DONE_MS) {
      node.hidden = false;
      node.classList.add("finished");
      node.classList.remove("indet");
      arc.setAttribute("stroke-dashoffset", "0");
      node.title = "İndirme tamamlandı\nTıkla: indirmeler";
      node.dataset.pct = "100";
      win.clearTimeout(doneTimer);
      doneTimer = win.setTimeout(() => queue(), DONE_MS - (Date.now() - lastDoneAt) + 30);
    } else {
      node.hidden = true;
      node.classList.remove("finished", "indet");
    }
  };
  const queue = () => {
    if (!raf) raf = win.requestAnimationFrame(render);
  };

  const view = {
    onDownloadAdded: dl => { all.add(dl); queue(); },
    onDownloadChanged: dl => {
      if (dl.succeeded && !dl._rigelDone) {
        dl._rigelDone = true;
        lastDoneAt = Date.now();
      }
      queue();
    },
    onDownloadRemoved: dl => { all.delete(dl); queue(); },
  };
  Downloads.getList(priv ? Downloads.PRIVATE : Downloads.PUBLIC).then(l => {
    if (!alive) return;
    list = l;
    l.addView(view);
  }).catch(e => win.dump(`[rigel] indirme listesi alınamadı: ${e}\n`));

  d.add(() => {
    alive = false;
    win.clearTimeout(doneTimer);
    win.cancelAnimationFrame(raf);
    try { list?.removeView(view); } catch {}
    all.clear();
  });

  return { node, state };
}

// Seçili sekmenin yüklenme ilerlemesi adanın (Dock ve Komuta'da şeridin) alt kenarında ince çizgi olarak görünür.
// Firefox'un WebProgress sayıları sayfa akarken anlamlı olmadığı için (ilk anda neredeyse tam gelir) çizgi
// aşamalı ilerler: bağlanma, ilk yanıt, ardından yavaşlayan doluş; bitince doluyor ve siliniyor.

import { el } from "./util.mjs";
import { dropNodes } from "../shell/common.mjs";

const TICK = 180;

export function createProgress(win, d, { island }) {
  const { gBrowser } = win;
  let bar = null;
  let frac = 0;
  let ticker = 0;
  let fadeTimer = 0;

  const paint = () => bar?.style.setProperty("--p", String(frac));
  const stopTicker = () => {
    win.clearInterval(ticker);
    ticker = 0;
  };
  const clear = () => {
    stopTicker();
    win.clearTimeout(fadeTimer);
    fadeTimer = 0;
    if (bar) dropNodes([bar]);
    bar = null;
    frac = 0;
  };
  const start = () => {
    win.clearTimeout(fadeTimer);
    if (bar?.isConnected && !bar.classList.contains("end")) return;
    clear();
    bar = el(win.document, "span", { class: "rigel-progress" });
    island.append(bar);
    frac = 0.08;
    paint();
    ticker = win.setInterval(() => {
      frac += (0.86 - frac) * 0.045;
      paint();
    }, TICK);
  };
  const finish = () => {
    if (!bar) return;
    stopTicker();
    frac = 1;
    bar.classList.add("end");
    paint();
    const b = bar;
    win.clearTimeout(fadeTimer);
    fadeTimer = win.setTimeout(() => { if (bar === b) clear(); }, 420);
  };

  /** Seçili sekmenin durumuna göre çizgiyi kurar ya da bitirir. */
  const sync = tab => {
    if (tab.hasAttribute("busy")) start();
    else if (bar && !bar.classList.contains("end")) finish();
  };

  const listener = {
    onLocationChange(browser, _wp, _req, _loc, flags) {
      if (browser !== gBrowser.selectedBrowser || !bar) return;
      // Yanıt geldi: çizgi ileri atlar (aynı sayfa içi kaydırmalarda değil).
      if (!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT) && frac < 0.4) {
        frac = 0.4;
        paint();
      }
    },
    onStateChange(browser, _wp, _req, flags) {
      if (browser !== gBrowser.selectedBrowser) return;
      const W = Ci.nsIWebProgressListener;
      if ((flags & W.STATE_STOP) && (flags & W.STATE_IS_NETWORK)) finish();
    },
  };
  gBrowser.addTabsProgressListener(listener);
  d.add(() => { gBrowser.removeTabsProgressListener(listener); clear(); });
  d.on(gBrowser.tabContainer, "TabSelect", () => { clear(); sync(gBrowser.selectedTab); });

  return { sync, active: () => !!bar };
}

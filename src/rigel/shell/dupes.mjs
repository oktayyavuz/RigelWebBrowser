// Yinelenen sekme uyarısı: etkin sekme, başka bir sekmede zaten açık olan bir adrese (hash hariç) giderse küçük bir
// bildirim çıkar: "Bu sayfa zaten açık · Geç". Düğme öbür sekmeye geçer; yeni açılmış (geçmişi olmayan) sekme de kapanır.
// Yalnız http(s) ve file adresleri için; about:, yeni sekme, aynı belge içi gezinme (hash, pushState) ve yeniden yükleme sayılmaz.
// Maliyet: her üst düzey konum değişiminde açık sekmeler üzerinde tek geçiş (sekme sayısı kadar dize karşılaştırması).

import { el, icon, placeToast, tabLabel } from "./common.mjs";

const STARTUP_QUIET_MS = 5000;
const SHOW_MS = 7000;
const WEB = /^(https?|file):/;

const keyOf = spec => spec.replace(/#.*$/s, "");

export function watchDuplicates(win) {
  const { gBrowser } = win;
  const doc = win.document;
  const started = Date.now();
  const told = new WeakMap(); // sekme → son uyarılan adres
  let toastEl = null;
  let timer = 0;

  function dismiss() {
    win.clearTimeout(timer);
    toastEl?.remove();
    toastEl = null;
  }

  function offer(tab, other) {
    dismiss();
    const fresh = (() => {
      try {
        return (tab.linkedBrowser?.browsingContext?.sessionHistory?.count ?? 2) <= 1;
      } catch {
        return false;
      }
    })();
    const go = el(doc, "button", { class: "rigel-toast-act", title: fresh ? "Açık olana geç, bu sekmeyi kapat" : "Açık olana geç" }, "Geç");
    placeToast(win);
    toastEl = el(doc, "div", { id: "rigel-toast", class: "rigel-dup-toast", role: "status", title: tabLabel(other) },
      icon(doc, "tab", 14), el(doc, "span", { text: "Bu sayfa zaten açık" }), go);
    go.addEventListener("click", () => {
      dismiss();
      gBrowser.selectedTab = other;
      if (fresh && tab.isConnected && !tab.pinned) gBrowser.removeTab(tab, { animate: true });
    });
    doc.documentElement.append(toastEl);
    timer = win.setTimeout(dismiss, SHOW_MS);
  }

  const listener = {
    onLocationChange(browser, webProgress, request, location, flags) {
      try {
        if (!webProgress.isTopLevel || !location) return;
        if (flags & (Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT | Ci.nsIWebProgressListener.LOCATION_CHANGE_RELOAD)) return;
        if (Date.now() - started < STARTUP_QUIET_MS) return;
        const tab = gBrowser.getTabForBrowser(browser);
        if (!tab || !tab.selected || tab.closing) return;
        const spec = location.spec;
        if (!WEB.test(spec)) return;
        const key = keyOf(spec);
        if (told.get(tab) === key) return;
        const other = gBrowser.tabs.find(t => t !== tab && !t.closing && t.linkedBrowser?.currentURI?.spec && WEB.test(t.linkedBrowser.currentURI.spec) &&
          keyOf(t.linkedBrowser.currentURI.spec) === key);
        if (!other) return;
        told.set(tab, key);
        offer(tab, other);
      } catch (e) {
        win.dump(`[rigel] yinelenen sekme denetimi: ${e}\n`);
      }
    },
  };
  gBrowser.addTabsProgressListener(listener);
  gBrowser.tabContainer.addEventListener("TabSelect", dismiss);

  return () => {
    gBrowser.removeTabsProgressListener(listener);
    gBrowser.tabContainer.removeEventListener("TabSelect", dismiss);
    dismiss();
  };
}

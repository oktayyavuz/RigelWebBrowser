// Bölünmüş görünüm: Firefox'un yerleşik iki sekmeli görünümünün üstüne oran, yer değiştirme ve kayıtlı ikililer.
// Oran bölmeye bağlıdır: pencere küçülüp büyüyünce korunur, ayırıcı elle sürüklenince yeni oran alınır.
//
//   rigel.split.ratio  yeni bölmelerde soldaki sayfanın payı     rigel.split.pairs  JSON [{ id, name, urls, ratio }]
//   Rigel.split = { active(), ratio(), setRatio(n), swap(), with(tab), pairs(), savePair(), openPair(id), removePair(id) }

import { cleanPairs, leftWidth } from "./core.mjs";
import { Disposer } from "../zen/util.mjs";

const RATIO = "rigel.split.ratio";
const PAIRS = "rigel.split.pairs";
const ENABLED = "browser.tabs.splitView.enabled";

export function init(win) {
  const doc = win.document;
  if (doc.documentElement.hasAttribute("taskbartab")) return null;
  const { gBrowser } = win;
  const Rigel = (win.Rigel ??= {});
  const P = Services.prefs;
  const d = new Disposer();
  const toast = (t, o) => Rigel.toast?.(t, o);
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  const ratios = new WeakMap(); // bölme → soldaki payın yüzdesi

  const enabled = () => P.getBoolPref(ENABLED, false);
  const active = () => gBrowser.selectedTab?.splitview ?? null;
  const total = view => view.panels.reduce((n, p) => n + p.getBoundingClientRect().width, 0);

  function measured(view) {
    const [l] = view.panels;
    const w = total(view);
    return l && w > 0 ? Math.round((l.getBoundingClientRect().width / w) * 100) : 50;
  }

  function layout(view) {
    const ratio = ratios.get(view);
    if (!view?.isConnected || view.tabs.length !== 2 || ratio === undefined) return;
    const [left] = view.panels;
    view.resetRightPanelWidth();
    if (ratio === 50) {
      left.removeAttribute("width");
      left.style.removeProperty("width");
      return;
    }
    const w = leftWidth(ratio, total(view));
    if (!w) return;
    left.setAttribute("width", String(w));
    left.style.setProperty("width", w + "px");
  }

  function setRatio(n, view = active()) {
    if (!view) return;
    ratios.set(view, n);
    layout(view);
  }

  // Bölme öne gelince paneller yerleşsin, sonra oran uygulansın.
  d.on(gBrowser.tabContainer, "TabSplitViewActivate", e => {
    const view = e.detail?.splitview;
    if (!view) return;
    if (!ratios.has(view)) ratios.set(view, P.getIntPref(RATIO, 50));
    win.requestAnimationFrame(() => layout(view));
  });

  let raf = 0;
  d.on(win, "resize", e => {
    if (e.target !== win || raf || !active()) return;
    raf = win.requestAnimationFrame(() => {
      raf = 0;
      if (active()) layout(active());
    });
  });
  // Ayırıcı bırakılınca (fare ya da klavye) ölçülen oran yeni oran olur.
  const adopt = e => {
    if (!e.target?.classList?.contains("split-view-splitter")) return;
    const view = active();
    if (view) win.setTimeout(() => view.isConnected && ratios.set(view, measured(view)), 50);
  };
  d.on(gBrowser.tabpanels, "mouseup", adopt, true);
  d.on(gBrowser.tabpanels, "keyup", adopt, true);
  d.on(gBrowser.tabpanels, "dblclick", e => {
    if (e.target?.classList?.contains("split-view-splitter")) setRatio(50);
  }, true);

  function swap() {
    const view = active();
    if (!view || view.tabs.length !== 2) return;
    const r = ratios.get(view) ?? 50;
    view.reverseTabs();
    // Geniş olan sayfa geniş kalsın: payla birlikte yer değiştirir.
    win.requestAnimationFrame(() => setRatio(100 - r, view));
  }

  /** Etkin sekmeyi verilen sekmeyle yan yana koyar. */
  function withTab(tab) {
    const cur = gBrowser.selectedTab;
    if (!enabled() || !tab || tab === cur || tab.closing) return null;
    if (cur.pinned || tab.pinned) {
      toast("Sabitlenmiş sekme bölünemez", { error: true });
      return null;
    }
    if (cur.splitview || tab.splitview) {
      toast("Bu sekmelerden biri zaten yan yana açık", { error: true });
      return null;
    }
    return gBrowser.addTabSplitView([cur, tab], { insertBefore: cur });
  }

  // ---- Kayıtlı ikililer -----------------------------------------------------------------------------------------
  function pairs() {
    try {
      return cleanPairs(JSON.parse(P.getStringPref(PAIRS, "[]")));
    } catch {
      return [];
    }
  }
  const writePairs = l => P.setStringPref(PAIRS, JSON.stringify(cleanPairs(l)));

  async function savePair() {
    const view = active();
    if (!view || view.tabs.length !== 2) return null;
    const urls = view.tabs.map(t => t.linkedBrowser.currentURI.spec);
    if (!urls.every(u => /^https?:/.test(u))) {
      toast("Yalnız web sayfaları ikili olarak kaydedilebilir", { error: true });
      return null;
    }
    const host = u => Services.io.newURI(u).host.replace(/^www\./, "");
    const name = await Rigel.dialog?.prompt({
      title: "İkiliyi kaydet", label: "Ad", value: `${host(urls[0])} ve ${host(urls[1])}`, required: true, okLabel: "Kaydet",
      message: "İki sayfa ve aralarındaki oran kaydedilir; komut paletinden tek seferde açılır.",
    });
    if (!name) return null;
    const pair = { id: "s" + Date.now().toString(36), name, urls, ratio: ratios.get(view) ?? 50 };
    writePairs([...pairs(), pair]);
    toast("İkili kaydedildi");
    return pair;
  }

  function openPair(id) {
    const p = pairs().find(x => x.id === id);
    if (!p || !enabled()) return null;
    const tabs = p.urls.map(u => gBrowser.addTab(u, { triggeringPrincipal: system }));
    const view = gBrowser.addTabSplitView(tabs);
    if (view) ratios.set(view, p.ratio);
    gBrowser.selectedTab = tabs[0];
    return view;
  }
  const removePair = id => writePairs(pairs().filter(p => p.id !== id));

  // ---- Komutlar -------------------------------------------------------------------------------------------------
  let ids = [];
  function syncCommands() {
    const reg = Rigel.commands;
    if (!reg) return;
    for (const id of ids) reg.unregister(id);
    ids = [];
    const put = c => {
      reg.register({ icon: "split", ...c });
      ids.push(c.id);
    };
    const inSplit = () => active()?.tabs.length === 2;
    for (const [n, label] of [[50, "eşit"], [67, "sol geniş"], [33, "sağ geniş"]]) {
      put({ id: `split.ratio.${n}`, label: `Bölünmüş görünüm: ${label}`, sub: `${n} / ${100 - n}`, when: inSplit, run: () => setRatio(n) });
    }
    put({ id: "split.swap", label: "Yan yana sayfaların yerini değiştir", when: inSplit, run: swap });
    put({ id: "split.save", label: "Bu ikiliyi kaydet", sub: "sayfalar ve oran", when: inSplit, run: savePair });
    put({
      id: "split.remove", label: "Kayıtlı ikiliyi sil", when: () => pairs().length > 0,
      run: async () => {
        const id = await Rigel.dialog?.pick({
          title: "Kayıtlı ikiliyi sil", options: pairs().map(p => ({ value: p.id, label: p.name })), columns: 1, custom: false, okLabel: "Sil",
        });
        if (id) removePair(id);
      },
    });
    for (const p of pairs()) {
      put({ id: `split.open.${p.id}`, label: `Yan yana aç: ${p.name}`, when: enabled, run: () => openPair(p.id) });
    }
  }
  d.pref(PAIRS, syncCommands);
  d.add(() => {
    for (const id of ids) Rigel.commands?.unregister?.(id);
  });
  if (Rigel.commands) syncCommands();
  else d.on(win, "rigel:components-ready", syncCommands, { once: true });

  const api = {
    active: () => !!active(),
    ratio: () => (active() ? ratios.get(active()) ?? measured(active()) : 0),
    setRatio: n => setRatio(n), swap, with: withTab, pairs, savePair, openPair, removePair,
  };
  Rigel.split = api;
  if (active()) {
    ratios.set(active(), measured(active()));
  }

  return {
    destroy() {
      win.cancelAnimationFrame(raf);
      d.run();
      if (Rigel.split === api) delete Rigel.split;
    },
  };
}

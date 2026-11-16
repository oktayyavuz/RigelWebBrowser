// Sonra oku listesi ve sekme erteleme. Kayıt profil klasöründe rigel-later.json.
//
//   Rigel.later.add(tab?, { close })      sekmeyi okuma listesine ekler
//   Rigel.later.snooze(tab?, dueMs)       sekmeyi kapatır, dueMs (epoch ms) gelince geri açar
//   Rigel.later.list()  Rigel.later.openList()  Rigel.later.checkDue()
//
// Zamanlayıcı dakikada bir ve açılışta ertelenenlere bakar. Çok pencere varken yalnız en son kullanılan
// pencere açar; açılacak kayıt dosyadan silinerek sahiplenilir, aynı sekme iki kez açılmaz.

import { jsonStore, newId, whenText, isBlankUrl, tabInfo } from "../sessions/store.mjs";
import { openPop } from "../webpanels/pop.mjs";

const store = jsonStore("rigel-later.json", () => ({ version: 1, later: [], snoozed: [] }));
const TICK_MS = 60 * 1000;

/** Hazır erteleme zamanları. `now` verilerek sınanabilir. */
export function presets(now = new Date()) {
  const at = (dayOffset, h) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, h, 0, 0, 0).getTime();
  const evening = at(0, 19) > now.getTime() + 60 * 1000 ? { due: at(0, 19), label: "Akşam 19:00" } : { due: at(1, 19), label: "Yarın akşam 19:00" };
  return [
    { id: "1h", label: "1 saat", due: now.getTime() + 3600 * 1000 },
    { id: "evening", ...evening },
    { id: "tomorrow", label: "Yarın 09:00", due: at(1, 9) },
    { id: "nextweek", label: "Haftaya", due: at(7, 9) },
  ];
}

export function init(win) {
  const { gBrowser, Rigel } = win;
  const toast = (t, o) => Rigel.toast?.(t, o);
  const system = () => Services.scriptSecurityManager.getSystemPrincipal();
  let timer = 0;

  const isPage = tab => {
    if (!tab || tab.closing) return null;
    const info = tabInfo(win, tab);
    return /^https?:/.test(info.url) ? info : null;
  };

  async function add(tab = gBrowser.selectedTab, { close = false } = {}) {
    const info = isPage(tab);
    if (!info) return toast("Bu sayfa listeye eklenemez", { error: true });
    const r = await store.update(data => {
      if (data.later.some(x => x.url === info.url)) return "var";
      data.later.unshift({ id: newId(), url: info.url, title: info.title, added: Date.now() });
      return "eklendi";
    });
    toast(r === "var" ? "Zaten okuma listesinde" : "Okuma listesine eklendi");
    if (close) closeTab(tab);
    return r;
  }

  function closeTab(tab) {
    if (gBrowser.tabs.length <= 1) gBrowser.addTrustedTab(win.BROWSER_NEW_TAB_URL || "about:newtab", { skipAnimation: true });
    gBrowser.removeTab(tab);
  }

  async function snooze(tab = gBrowser.selectedTab, due) {
    const info = isPage(tab);
    if (!info) return toast("Bu sekme ertelenemez", { error: true });
    due = Number(due);
    if (!due) return;
    const space = Rigel.spaces?.spaceOf?.(tab) || "";
    await store.update(data => {
      data.snoozed.push({ id: newId(), url: info.url, title: info.title, due, added: Date.now(), container: info.userContextId || 0, space });
    });
    closeTab(tab);
    toast(`Sekme ertelendi: ${whenText(due)}`);
  }

  async function snoozePick() {
    const ps = presets();
    const id = await win.Rigel.dialog?.pick({
      title: "Sekmeyi ertele", message: "Sekme kapanır, seçtiğin zamanda geri açılır.",
      options: ps.map(p => ({ value: p.id, label: `${p.label}  ·  ${whenText(p.due)}` })), columns: 1, custom: false, okLabel: "Ertele",
    });
    const p = ps.find(x => x.id === id);
    if (p) await snooze(gBrowser.selectedTab, p.due);
  }

  /** Vakti gelen ertelenmiş sekmeleri açar. `force` pencere denetimini atlar. */
  async function checkDue({ force = false, now = Date.now() } = {}) {
    if (!force && Services.wm.getMostRecentWindow("navigator:browser") !== win) return 0;
    const due = await store.update(data => {
      const ready = data.snoozed.filter(s => s.due <= now);
      if (ready.length) data.snoozed = data.snoozed.filter(s => s.due > now);
      return ready;
    });
    if (!due.length) return 0;
    const spaces = Rigel.spaces;
    for (const s of due) {
      const tab = gBrowser.addTab(s.url, { triggeringPrincipal: system(), inBackground: true, skipAnimation: true, userContextId: s.container || 0 });
      if (s.space && spaces?.list?.().some(x => x.id === s.space)) {
        tab.setAttribute("rigel-space", s.space);
        try {
          win.SessionStore.setCustomTabValue(tab, "rigelSpace", s.space);
        } catch {}
      }
    }
    spaces?.switchTo?.(spaces.active());
    toast(due.length > 1 ? `${due.length} ertelenen sekme geri geldi` : "Ertelenen sekme geri geldi");
    refreshCommands();
    return due.length;
  }

  const list = async () => {
    const d = await store.read();
    return { later: d.later, snoozed: [...d.snoozed].sort((a, b) => a.due - b.due) };
  };

  function openList() {
    return openPop(win, {
      id: "later", title: "Sonra oku", empty: "Liste boş. \"Sonra oku\" ile sayfa ekle.",
      items: async () => {
        const { later, snoozed } = await list();
        return [
          ...later.map(x => ({
            id: x.id, title: x.title || x.url, url: x.url, sub: new URL(x.url).hostname.replace(/^www\./, ""),
            run: async () => {
              await store.update(d => { d.later = d.later.filter(y => y.id !== x.id); });
              win.openTrustedLinkIn(x.url, "tab");
            },
            actions: [{ title: "Listeden sil", icon: "close", danger: true, run: () => store.update(d => { d.later = d.later.filter(y => y.id !== x.id); }) }],
          })),
          ...snoozed.map(x => ({
            id: x.id, title: x.title || x.url, url: x.url, sub: `Ertelendi · ${whenText(x.due)}`,
            run: async () => {
              await store.update(d => { d.snoozed = d.snoozed.filter(y => y.id !== x.id); });
              win.openTrustedLinkIn(x.url, "tab");
            },
            actions: [{ title: "Ertelemeyi iptal et", icon: "close", danger: true, run: () => store.update(d => { d.snoozed = d.snoozed.filter(y => y.id !== x.id); }) }],
          })),
        ];
      },
      footer: [{ label: "Sekmeyi ekle", icon: "plus", run: () => add() }],
    });
  }

  let lastIds = [];
  function refreshCommands() {
    const reg = Rigel.commands;
    if (!reg) return;
    const page = () => !!isPage(gBrowser.selectedTab);
    const ids = new Set();
    const add_ = spec => {
      ids.add(spec.id);
      reg.register(spec);
    };
    add_({ id: "later.add", label: "Sonra oku", icon: "bookmark", sub: "sayfayı okuma listesine ekle", keywords: "sonra oku listeye ekle sakla", when: page, run: () => add() });
    add_({ id: "later.addClose", label: "Sonra oku ve kapat", icon: "bookmark", sub: "listeye ekle, sekmeyi kapat", keywords: "sonra oku kapat", when: page, run: () => add(gBrowser.selectedTab, { close: true }) });
    add_({ id: "later.list", label: "Okuma listesi", icon: "bookmark", sub: "sonra okunacaklar ve ertelenen sekmeler", keywords: "sonra oku ertelenen liste", run: openList });
    add_({ id: "later.snooze", label: "Sekmeyi ertele…", icon: "history", sub: "kapat, seçilen zamanda geri getir", keywords: "ertele zamanla hatırlat snooze", when: page, run: snoozePick });
    for (const { id: pid } of presets()) {
      const cur = () => presets().find(x => x.id === pid);
      add_({
        id: `later.snooze.${pid}`, label: () => `Sekmeyi ertele: ${cur().label}`, icon: "history", sub: () => whenText(cur().due),
        keywords: "ertele zamanla hatırlat snooze", when: page, run: () => snooze(gBrowser.selectedTab, cur().due),
      });
    }
    for (const id of lastIds) if (!ids.has(id)) reg.unregister?.(id);
    lastIds = [...ids];
  }

  const onReady = () => refreshCommands();
  refreshCommands();
  win.addEventListener("rigel:components-ready", onReady);
  timer = win.setInterval(() => checkDue().catch(e => dump(`[rigel] erteleme denetimi: ${e}\n`)), TICK_MS);
  const boot = win.setTimeout(() => checkDue().catch(() => {}), 3000);

  const api = { add, snooze, list, openList, checkDue, presets };
  Rigel.later = api;
  return {
    destroy() {
      win.clearInterval(timer);
      win.clearTimeout(boot);
      win.removeEventListener("rigel:components-ready", onReady);
      if (Rigel.later === api) delete Rigel.later;
    },
  };
}

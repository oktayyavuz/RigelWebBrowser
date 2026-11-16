// Adlı oturumlar: penceredeki sekme kümesini (gruplar, sabitlenmiş sekmeler, alanlar) adla kaydet, sonra yeni
// pencerede ya da bu pencerede aç. Kayıt profil klasöründe rigel-sessions.json.
//
//   Rigel.sessions.save(name)  → kaydeder (aynı ad varsa üzerine yazar)
//   Rigel.sessions.open(id, "new" | "here")   Rigel.sessions.remove(id)   Rigel.sessions.list()   Rigel.sessions.manager()

import { jsonStore, newId, ago, isBlankUrl, tabInfo } from "./store.mjs";
import { openPop } from "../webpanels/pop.mjs";

const FILE = "rigel-sessions.json";
const store = jsonStore(FILE, () => ({ version: 1, sessions: [] }));
const sleep = (win, ms) => new Promise(r => win.setTimeout(r, ms));

/** Penceredeki sekmeleri sade bir listeye çevirir. */
export function capture(win) {
  const { gBrowser, Rigel } = win;
  const spaces = Rigel?.spaces;
  const spaceList = spaces?.list?.() ?? [];
  const tabs = [];
  for (const tab of gBrowser.tabs) {
    if (tab.closing || tab.hasAttribute("rigel-glance") || tab === win.FirefoxViewHandler?.tab) continue;
    const { url, title, userContextId } = tabInfo(win, tab);
    if (isBlankUrl(url, win)) continue;
    const g = tab.group;
    const sid = tab.pinned ? "" : spaces?.spaceOf?.(tab) || "";
    tabs.push({
      url, title,
      pinned: !!tab.pinned,
      group: g ? { id: String(g.id), label: g.label || "", color: g.color || "" } : null,
      space: sid ? { id: sid, name: spaceList.find(s => s.id === sid)?.name ?? "" } : null,
      container: userContextId || 0,
    });
  }
  return tabs;
}

async function whenReady(w) {
  for (let i = 0; i < 100; i++) {
    if (w.gBrowserInit?.delayedStartupFinished && w.gBrowser?.tabs?.length) return true;
    await sleep(w, 100);
  }
  return false;
}

/** Oturumun sekmelerini `w` penceresine ekler; eklenen sekmeleri döndürür. */
export async function restoreInto(w, session) {
  const { gBrowser } = w;
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  if (session.tabs.some(t => t.space)) {
    for (let i = 0; i < 30 && !w.Rigel?.spaces; i++) await sleep(w, 100);
  }
  const spaces = w.Rigel?.spaces;
  const spaceList = spaces?.list?.() ?? [];
  const made = [];
  let selected = null;
  for (const t of session.tabs) {
    // Seçilecek ilk sekme hemen yüklenir, kalanlar sekmeye geçilince (bellek ve ağ tasarrufu).
    const first = !selected && !t.pinned;
    let tab;
    try {
      tab = gBrowser.addTab(t.url, {
        triggeringPrincipal: system, skipAnimation: true, inBackground: true,
        pinned: !!t.pinned, userContextId: t.container || 0, createLazyBrowser: !first && !t.pinned,
        title: t.title,
      });
    } catch (e) {
      dump(`[rigel] oturum sekmesi açılamadı (${t.url}): ${e}\n`);
      continue;
    }
    if (first) selected = tab;
    else if (t.title) {
      try {
        gBrowser.setInitialTabTitle(tab, t.title);
      } catch {}
    }
    if (t.space && spaces) {
      const sp = spaceList.find(s => s.id === t.space.id) ?? spaceList.find(s => s.name === t.space.name);
      if (sp) {
        tab.setAttribute("rigel-space", sp.id);
        try {
          w.SessionStore.setCustomTabValue(tab, "rigelSpace", sp.id);
        } catch {}
      }
    }
    made.push({ tab, t });
  }
  // Gruplar: aynı grup kimliğine sahip sekmeler yeni bir grupta toplanır.
  const groups = new Map();
  for (const { tab, t } of made) {
    if (!t.group || tab.pinned) continue;
    if (!groups.has(t.group.id)) groups.set(t.group.id, { g: t.group, tabs: [] });
    groups.get(t.group.id).tabs.push(tab);
  }
  for (const { g, tabs } of groups.values()) {
    try {
      gBrowser.addTabGroup(tabs, { label: g.label, color: g.color || undefined });
    } catch (e) {
      dump(`[rigel] oturum grubu kurulamadı: ${e}\n`);
    }
  }
  if (selected) gBrowser.selectedTab = selected;
  w.Rigel?.spaces?.switchTo?.(w.Rigel.spaces.active());
  return made.map(m => m.tab);
}

export function init(win) {
  const { Rigel } = win;
  const toast = (t, o) => Rigel.toast?.(t, o);
  const dialog = () => win.Rigel.dialog;

  const list = async () => (await store.read()).sessions;

  async function save(name, { overwrite = false } = {}) {
    name = String(name ?? "").trim();
    if (!name) return null;
    const tabs = capture(win);
    if (!tabs.length) {
      toast("Kaydedilecek sekme yok", { error: true });
      return null;
    }
    const result = await store.update(data => {
      const existing = data.sessions.find(s => s.name.toLowerCase() === name.toLowerCase());
      if (existing && !overwrite) return { clash: true };
      const entry = existing ?? { id: newId(), name, created: Date.now(), tabs: [] };
      entry.tabs = tabs;
      entry.updated = Date.now();
      if (!existing) data.sessions.push(entry);
      return { session: entry, replaced: !!existing };
    });
    if (result.session) {
      refreshCommands();
      toast(`"${name}" oturumu kaydedildi (${tabs.length} sekme)`);
    }
    return result;
  }

  async function promptSave() {
    const name = await dialog()?.prompt({
      title: "Oturumu kaydet", label: "Oturum adı", placeholder: "çalışma, anime, okul…", okLabel: "Kaydet", required: true,
    });
    if (!name) return;
    const r = await save(name);
    if (r?.clash) {
      const ok = await dialog()?.confirm({ title: "Üzerine yaz", message: `"${name}" adlı oturum var. Güncel sekmelerle değiştirilsin mi?`, okLabel: "Değiştir" });
      if (ok) await save(name, { overwrite: true });
    }
  }

  async function open(id, mode) {
    const session = (await list()).find(s => s.id === id);
    if (!session) return;
    if (!mode) {
      mode = await dialog()?.pick({
        title: `Oturum aç: ${session.name}`, message: `${session.tabs.length} sekme`,
        options: [{ value: "new", label: "Yeni pencerede aç" }, { value: "here", label: "Bu pencerede aç, mevcut sekmeler kapansın" }],
        columns: 1, custom: false, okLabel: "Aç",
      });
      if (!mode) return;
    }
    if (mode === "new") {
      const w = win.OpenBrowserWindow();
      if (!w || !(await whenReady(w))) return toast("Yeni pencere açılamadı", { error: true });
      const old = [...w.gBrowser.tabs];
      const made = await restoreInto(w, session);
      if (made.length) w.gBrowser.removeTabs(old);
      return;
    }
    const old = [...win.gBrowser.tabs];
    const made = await restoreInto(win, session);
    if (!made.length) return;
    win.gBrowser.removeTabs(old.filter(t => !made.includes(t)));
    toast(`"${session.name}" oturumu açıldı`);
  }

  async function remove(id, { ask = true } = {}) {
    const session = (await list()).find(s => s.id === id);
    if (!session) return false;
    if (ask) {
      const ok = await dialog()?.confirm({ title: "Oturumu sil", message: `"${session.name}" oturumu silinsin mi?`, okLabel: "Sil", danger: true });
      if (!ok) return false;
    }
    await store.update(data => {
      data.sessions = data.sessions.filter(s => s.id !== id);
    });
    refreshCommands();
    return true;
  }

  async function pickSession(title) {
    const all = await list();
    if (!all.length) {
      toast("Kayıtlı oturum yok", { error: true });
      return null;
    }
    return dialog()?.pick({
      title, options: all.map(s => ({ value: s.id, label: s.name })), columns: 1, custom: false, okLabel: "Seç",
    });
  }

  function manager() {
    return openPop(win, {
      id: "sessions", title: "Oturumlar", empty: "Kayıtlı oturum yok. \"Oturumu kaydet\" ile başla.",
      items: async () => (await list()).map(s => {
        const groups = new Set(s.tabs.filter(t => t.group).map(t => t.group.id)).size;
        return {
          id: s.id, title: s.name, icon: null,
          sub: [`${s.tabs.length} sekme`, groups ? `${groups} grup` : "", ago(s.updated ?? s.created)].filter(Boolean).join(" · "),
          run: () => open(s.id),
          actions: [
            { title: "Yeni pencerede aç", icon: "layout", run: () => open(s.id, "new") },
            { title: "Güncel sekmelerle güncelle", icon: "reload", run: async () => {
              const ok = await dialog()?.confirm({ title: "Oturumu güncelle", message: `"${s.name}" şimdiki sekmelerle değiştirilsin mi?`, okLabel: "Güncelle" });
              if (ok) await save(s.name, { overwrite: true });
            } },
            { title: "Sil", icon: "close", danger: true, run: () => remove(s.id) },
          ],
        };
      }),
      footer: [{ label: "Geçerli pencereyi kaydet…", icon: "plus", run: promptSave }],
    });
  }

  // --- Komutlar ----------------------------------------------------------------------
  let lastIds = [];
  async function refreshCommands() {
    const reg = Rigel.commands;
    if (!reg) return;
    const sessions = await list();
    const ids = new Set();
    const add = spec => {
      ids.add(spec.id);
      reg.register(spec);
    };
    add({ id: "sessions.save", label: "Oturumu kaydet…", icon: "download", sub: "bu penceredeki sekmeleri adla sakla", keywords: "oturum kaydet sekme seti", run: promptSave });
    add({ id: "sessions.manage", label: "Oturumlar", icon: "layout", sub: "kayıtlı oturumları aç, güncelle, sil", keywords: "oturum yönet çalışma", run: manager });
    for (const s of sessions) {
      add({
        id: `sessions.open.${s.id}`, label: `Oturum aç: ${s.name}`, icon: "arrow", sub: `${s.tabs.length} sekme`,
        keywords: "oturum aç sekme seti", run: () => open(s.id),
      });
    }
    if (sessions.length) {
      add({
        id: "sessions.delete", label: "Oturumu sil…", icon: "close", keywords: "oturum sil kaldır",
        run: async () => {
          const id = await pickSession("Silinecek oturum");
          if (id) await remove(id);
        },
      });
    }
    for (const id of lastIds) if (!ids.has(id)) reg.unregister?.(id);
    lastIds = [...ids];
  }

  const onReady = () => refreshCommands();
  if (Rigel.commands) refreshCommands();
  win.addEventListener("rigel:components-ready", onReady);
  const api = { list, save, open, remove, manager, capture };
  Rigel.sessions = api;
  return {
    destroy() {
      win.removeEventListener("rigel:components-ready", onReady);
      if (Rigel.sessions === api) delete Rigel.sessions;
    },
  };
}

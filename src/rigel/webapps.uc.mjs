// ==UserScript==
// @name           Rigel web uygulamaları
// @description    "Uygulama olarak kur" komutu ve menü öğesi; web uygulaması pencerelerinde sade görünüm
// ==/UserScript==

// Asıl iş webapps/api.mjs'te (Firefox'un yerleşik Taskbar Tabs özelliği). Burada: komut, uygulama menüsü öğesi
// ve uygulama penceresi için stil.

const BASE = "chrome://userscripts/content/";
const Rigel = (window.Rigel ??= {});
const root = document.documentElement;
const api = () => import(BASE + "webapps/api.mjs");
const toast = (text, opts) => import(BASE + "commands/ui.mjs").then(m => m.toast(window, text, opts)).catch(() => {});

async function install(tab = window.gBrowser.selectedTab) {
  const { install: doInstall, whyNot } = await api();
  const why = whyNot(tab);
  if (why) return toast(why, { error: true });
  try {
    const r = await doInstall(tab);
    // Sekme yeni pencereye taşındı; bildirimi o pencerede göster (komut dosyaları yüklenince).
    const text = r.created ? `"${r.name}" uygulama olarak kuruldu` : `"${r.name}" zaten kurulu`;
    for (let i = 0; i < 30 && !r.window?.Rigel?.webapps?.notice; i++) await new Promise(res => window.setTimeout(res, 100));
    r.window?.Rigel?.webapps?.notice?.(text);
  } catch (e) {
    dump(`[rigel-apps] kurulamadı: ${e}\n${e?.stack ?? ""}\n`);
    toast("Uygulama kurulamadı: " + (e?.message ?? e), { error: true });
  }
}

/** Uygulama olarak kurulabilecek açık sekmeler (alan adı başına bir, son kullanılan önce). */
async function candidates() {
  const { whyNot } = await api();
  const seen = new Set();
  return [...window.gBrowser.tabs]
    .filter(t => !t.closing && !whyNot(t))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
    .filter(t => {
      const host = t.linkedBrowser.currentURI.host;
      if (seen.has(host)) return false;
      seen.add(host);
      return true;
    })
    .map(t => ({ tab: t, title: t.label, host: t.linkedBrowser.currentURI.host.replace(/^www\./, ""), icon: t.getAttribute("image") || "" }));
}

Rigel.webapps = {
  install,
  candidates,
  notice: text => toast(text, { error: false }),
  eject: async () => (await import("moz-src:///browser/components/taskbartabs/TaskbarTabs.sys.mjs")).TaskbarTabs.ejectWindow(window),
};

if (root.hasAttribute("taskbartab")) {
  root.setAttribute("data-rigel-app", "");
  window.windowUtils.loadSheetUsingURIString(BASE + "webapps/app.css", window.windowUtils.AUTHOR_SHEET);
}

function registerCommands() {
  const reg = Rigel.commands?.register;
  if (!reg || Rigel.__webappCmds) return;
  Rigel.__webappCmds = true;
  reg({ id: "webapp.install", label: "Uygulama olarak kur", icon: "arrow", sub: "bu siteyi ayrı pencerede, masaüstü simgesiyle aç", keywords: "web uygulaması pwa uygulama kur site pencere", run: install });
  reg({ id: "webapp.list", label: "Web uygulamaları", icon: "arrow", sub: "kurulu uygulamaları yönet", keywords: "web uygulaması pwa kaldır", run: () => Rigel.settings?.open?.("uygulamalar") });
  if (root.hasAttribute("taskbartab")) {
    reg({ id: "webapp.eject", label: "Uygulamayı normal pencerede aç", icon: "arrow", run: () => Rigel.webapps.eject() });
  }
}
registerCommands();
window.addEventListener("rigel:components-ready", registerCommands);

// Uygulama (hamburger) menüsü: "Ayarlar"ın üstüne "Uygulama olarak kur".
function addMenuItem() {
  if (root.hasAttribute("taskbartab")) return;
  const find = id => window.PanelMultiView?.getViewNode(document, id) ?? document.getElementById(id);
  const place = () => {
    if (find("rigel-appmenu-webapp")) return true;
    const settings = find("appMenu-settings-button");
    if (!settings) return false;
    const b = document.createXULElement("toolbarbutton");
    b.id = "rigel-appmenu-webapp";
    b.className = "subviewbutton";
    b.setAttribute("label", "Uygulama olarak kur");
    b.addEventListener("command", () => {
      window.PanelUI?.hide?.();
      install();
    });
    settings.before(b);
    return true;
  };
  const panel = document.getElementById("appMenu-popup");
  if (!place()) panel?.addEventListener("popupshowing", place, { once: true });
}
const started = () => window.gBrowserInit?.delayedStartupFinished;
if (started()) addMenuItem();
else {
  const topic = "browser-delayed-startup-finished";
  const obs = subject => {
    if (subject !== window) return;
    Services.obs.removeObserver(obs, topic);
    addMenuItem();
  };
  Services.obs.addObserver(obs, topic);
}

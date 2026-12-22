// Web uygulamaları (site -> ayrı pencere + masaüstü girdisi). Firefox'un yerleşik "Taskbar Tabs" özelliğini kullanır:
// kayıt <profil>/taskbartabs/taskbartabs.json, pencereye ayrı sınıf (Wayland app_id / WM_CLASS) verilir,
// Linux'ta ~/.local/share/applications/<ad>.webapp-<kimlik>.desktop, Windows'ta Başlat menüsü kısayolu yazılır.
// Rigel yalnız: özelliği açar, IP adresli siteleri reddeder, Linux girdisini Rigel başlatıcısına yönlendirir.

import { setTimeout } from "resource://gre/modules/Timer.sys.mjs";

const TT = "moz-src:///browser/components/taskbartabs/TaskbarTabs.sys.mjs";
const TT_UTILS = "moz-src:///browser/components/taskbartabs/TaskbarTabsUtils.sys.mjs";
const PREF = "browser.taskbarTabs.enabled";

const taskbarTabs = () => ChromeUtils.importESModule(TT).TaskbarTabs;
const isWin = () => Services.appinfo.OS === "WINNT";
const isLinux = () => Services.appinfo.OS === "Linux";

export const isAppWindow = win => !!win?.document?.documentElement?.hasAttribute("taskbartab");

/** Sekme web uygulaması olabilir mi? Olamazsa nedenini döndürür (Türkçe), olabilirse null. */
export function whyNot(tab) {
  let uri;
  try { uri = tab?.linkedBrowser?.currentURI; } catch {}
  if (!uri || !/^https?$/.test(uri.scheme)) return "Yalnız web siteleri uygulama olarak kurulabilir.";
  if (/^[\d.]+$|:/.test(uri.host)) return "IP adresli siteler uygulama olarak kurulamaz.";
  // Firefox 161: XUL öğelerinde ownerGlobal yerine documentGlobal var.
  const win = tab.documentGlobal ?? tab.ownerGlobal;
  if (win?.PrivateBrowsingUtils?.isWindowPrivate(win)) return "Gizli pencereden uygulama kurulamaz.";
  return null;
}

/** Sitenin uygulama kaydı (varsa). */
export async function findFor(tab) {
  try {
    return await taskbarTabs().findTaskbarTab(tab.linkedBrowser.currentURI, tab.userContextId);
  } catch {
    return null;
  }
}

/** Kayıtlı uygulamalar: [{ id, name, startUrl, host, desktopFile }] */
export async function list() {
  const file = ChromeUtils.importESModule(TT_UTILS).TaskbarTabsUtils.getTaskbarTabsFolder();
  file.append("taskbartabs.json");
  try {
    const data = await IOUtils.readJSON(file.path);
    return (data.taskbarTabs ?? []).map(t => ({
      id: t.id, name: t.name || t.scopes?.[0]?.hostname || t.startUrl, startUrl: t.startUrl,
      host: t.scopes?.[0]?.hostname ?? "", desktopFile: t.shortcutRelativePath ?? "",
    }));
  } catch {
    return [];
  }
}

export async function remove(id) {
  await taskbarTabs().removeTaskbarTab(id);
}

export async function open(id) {
  const tt = taskbarTabs();
  await tt.openWindow(await tt.getTaskbarTab(id));
}

/** Rigel başlatıcısı (bin/rigel); MOZ_APP_LAUNCHER başlatıcı tarafından ayarlanır. */
const launcherPath = () => Services.env.get("MOZ_APP_LAUNCHER") || "";

const applicationsDir = () => {
  const data = Services.env.get("XDG_DATA_HOME") || PathUtils.join(Services.env.get("HOME"), ".local", "share");
  return PathUtils.join(data, "applications");
};

/**
 * Linux girdisini düzeltir: Exec Rigel başlatıcısını çağırsın (çıplak firefox ikilisi "--name rigel" olmadan
 * çalışan örneği bulamaz), StartupWMClass pencere sınıfıyla aynı olsun, uygulama menülerinde görünsün.
 */
async function fixDesktopEntry(id) {
  const tt = taskbarTabs();
  let rel = "";
  for (let i = 0; i < 40 && !rel; i++) {
    rel = (await tt.getTaskbarTab(id).catch(() => null))?.shortcutRelativePath ?? "";
    if (!rel) await new Promise(r => setTimeout(r, 150));
  }
  if (!rel) throw new Error("Masaüstü girdisi oluşturulamadı.");
  const path = PathUtils.join(applicationsDir(), rel);
  if (!(await IOUtils.exists(path))) return "";
  let text = await IOUtils.readUTF8(path);
  const launcher = launcherPath();
  if (launcher) {
    text = text.replace(/^Exec="[^"]*"/m, () => `Exec="${launcher.replace(/(["`$\\])/g, "\\$1")}"`);
  }
  const klass = rel.replace(/\.desktop$/, "");
  if (!/^StartupWMClass=/m.test(text)) text = text.replace(/^(Exec=.*)$/m, `$1\nStartupWMClass=${klass}`);
  if (!/^Categories=/m.test(text)) text = text.replace(/\s*$/, "\nCategories=Network;\n");
  await IOUtils.writeUTF8(path, text);
  return path;
}

/**
 * Sekmeyi web uygulamasına dönüştürür: sekme yeni (minimal) pencereye taşınır, masaüstü girdisi yazılır.
 * @returns {{ name: string, created: boolean, desktopFile: string }}
 */
export async function install(tab) {
  const why = whyNot(tab);
  if (why) throw new Error(why);
  if (!Services.prefs.getBoolPref(PREF, false)) Services.prefs.setBoolPref(PREF, true);
  const r = await taskbarTabs().moveTabIntoTaskbarTab(tab);
  let desktopFile = "";
  if (isLinux()) {
    try { desktopFile = await fixDesktopEntry(r.taskbarTab.id); } catch (e) { dump(`[rigel-apps] girdi düzeltilemedi: ${e}\n`); }
  }
  return { name: r.taskbarTab.name, created: r.created, desktopFile, window: r.window };
}

export const platformNote = () =>
  isWin() ? "Başlat menüsüne kısayol eklenir." : isLinux() ? "Uygulama menüsüne girdi eklenir; görev çubuğunda ayrı simgeyle görünür." : "";

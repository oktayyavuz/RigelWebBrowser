// Profil klasöründe küçük JSON dosyaları (tercihlere yazılmaz). Her değişiklik dosyayı yeniden okuyup
// günceller; böylece birden çok pencere birbirinin yazdığını ezmez. Yazmalar sıraya girer.

export function jsonStore(name, empty) {
  const path = PathUtils.join(PathUtils.profileDir, name);
  let chain = Promise.resolve();

  async function read() {
    try {
      const v = JSON.parse(await IOUtils.readUTF8(path));
      return v && typeof v === "object" && !Array.isArray(v) ? { ...empty(), ...v } : empty();
    } catch {
      return empty();
    }
  }

  /** fn(data) veriyi yerinde değiştirir; dönüş değeri çağırana verilir. */
  function update(fn) {
    const run = async () => {
      const data = await read();
      const result = await fn(data);
      await IOUtils.writeJSON(path, data, { tmpPath: path + ".tmp" });
      return result;
    };
    const p = chain.then(run, run);
    chain = p.then(() => {}, () => {});
    return p;
  }

  return { path, read, update };
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** "3 dk önce", "2 gün önce" gibi kısa göreli zaman. */
export function ago(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return "az önce";
  if (s < 3600) return `${Math.round(s / 60)} dk önce`;
  if (s < 86400) return `${Math.round(s / 3600)} sa önce`;
  return `${Math.round(s / 86400)} gün önce`;
}

const pad = n => String(n).padStart(2, "0");
/** "bugün 19:00", "yarın 09:00", "12 Kas 09:00". */
export function whenText(ts, now = new Date()) {
  const d = new Date(ts);
  const day0 = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day0(d) - day0(now)) / 86400000);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (diff === 0) return `bugün ${hm}`;
  if (diff === 1) return `yarın ${hm}`;
  const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  return `${d.getDate()} ${months[d.getMonth()]} ${hm}`;
}

/** Sekme listesine eklenmeyecek (boş) adresler. */
export const isBlankUrl = (url, win) =>
  !url || url === "about:blank" || /^about:(newtab|home|privatebrowsing|welcome)/.test(url) || url === win?.BROWSER_NEW_TAB_URL;

/** Bir sekmenin kalıcı adresi ve başlığı; uyutulmuş sekmelerde oturum durumundan okunur. */
export function tabInfo(win, tab) {
  let url = "";
  let title = "";
  let userContextId = tab.userContextId || 0;
  try {
    const st = JSON.parse(win.SessionStore.getTabState(tab));
    const e = st.entries?.[(st.index ?? st.entries.length) - 1];
    url = e?.url ?? "";
    title = e?.title ?? "";
    userContextId = st.userContextId ?? userContextId;
  } catch {}
  if (!url) url = tab.linkedBrowser?.currentURI?.spec ?? "";
  return { url, title: title || tab.label || url, userContextId };
}

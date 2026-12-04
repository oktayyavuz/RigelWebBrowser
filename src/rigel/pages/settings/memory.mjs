// Ayarlar › Bellek: otomatik uyutma, "asla uyutma" listesi, bellek tasarrufu profili, süreç başına canlı bellek tablosu.
import { h, icon, row, card, getPref, setPref, seg, toggle, watch, onDispose, chromeWin, notify } from "./ui.mjs";
import { MINUTES_PREF, NEVER_PREF, DEFAULT_MINUTES, neverSites, setNeverSites } from "chrome://userscripts/content/memory/unload.mjs";
import { SAVER_PREF, MODE_PREF, modeOf, setMode } from "chrome://userscripts/content/memory/saver.mjs";

const btn = (text, onclick, cls = "soft", ic) => h("button", { type: "button", class: "btn " + cls, onclick }, ic && icon(ic, 14), text);

const STYLE = `
.memtable { width: 100%; border-collapse: collapse; margin: 6px 0 10px; font-variant-numeric: tabular-nums; }
.memtable th { text-align: left; font-size: 11px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; color: var(--text-faint); padding: 6px 8px 6px 0; }
.memtable td { padding: 7px 8px 7px 0; border-top: 1px solid var(--border); vertical-align: middle; }
.memtable .num { text-align: right; white-space: nowrap; width: 90px; }
.memtable .kind { color: var(--text-dim); white-space: nowrap; width: 130px; }
.memtable .name { max-width: 0; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.memtable .act { width: 84px; text-align: right; }
.memtable .bar { display: block; height: 3px; margin-top: 4px; border-radius: 2px; background: var(--accent-fg); opacity: .7; }
.memtable .btn { height: 28px; padding: 0 10px; font-size: 12.5px; }
.memtotal { display: flex; align-items: baseline; gap: 10px; padding: 12px 0 2px; }
.memtotal b { font-size: 24px; font-variant-numeric: tabular-nums; }
.memtotal small { font-size: 12.5px; }
.neverlist .perm .host { font-family: var(--mono); font-size: 13px; }
`;
function ensureStyle() {
  if (document.getElementById("rigel-memory-style")) return;
  document.head.append(h("style", { id: "rigel-memory-style", text: STYLE }));
}

// ---------------------------------------------------------------- süreç bilgisi
const MB = bytes => (bytes / 1048576 >= 100 ? Math.round(bytes / 1048576) : (bytes / 1048576).toFixed(1).replace(".", ",")) + " MB";
// Süreç türü -> [satır adı, tür sütunu]
const KIND = {
  browser: ["Rigel (ana süreç)", "Rigel"], gpu: ["Grafik süreci", "Sistem"], socket: ["Ağ süreci", "Sistem"], rdd: ["Medya çözücü", "Sistem"],
  utility: ["Yardımcı süreç", "Sistem"], forkServer: ["Süreç üretici", "Sistem"], inference: ["Yapay zekâ (çeviri)", "Sistem"],
  gmpPlugin: ["Medya eklentisi", "Sistem"], extension: ["Eklentiler (arka plan sayfaları)", "Eklenti"],
  preallocated: ["Hazır bekleyen süreç", "Sistem"], privilegedabout: ["Rigel sayfaları", "Rigel"], privilegedmozilla: ["Rigel sayfaları", "Rigel"],
  file: ["Yerel dosyalar", "Sekme"],
};
const kindOf = type => KIND[type] ?? (/^web/.test(type) || type === "withCoopCoep" ? ["Web", "Sekme"] : [type, "Sistem"]);

function hostOf(uri) {
  try { return new URL(uri).host.replace(/^www\./, ""); } catch { return ""; }
}

/** Tüm tarayıcı pencerelerindeki sekmeler: dış pencere kimliğine göre. */
function tabIndex() {
  const map = new Map();
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    for (const tab of win.gBrowser?.tabs ?? []) {
      const id = tab.linkedBrowser?.outerWindowID;
      if (id) map.set(id, { tab, win });
    }
  }
  return map;
}

function describe(child, tabs) {
  const pages = (child.windows ?? []).filter(w => w.isProcessRoot !== false && w.documentURI?.spec);
  const items = pages.map(w => {
    const t = tabs.get(w.outerWindowId);
    const spec = w.documentURI.spec;
    return { tab: t?.tab, win: t?.win, title: t?.tab?.label || w.documentTitle || hostOf(spec) || spec, host: hostOf(spec) };
  });
  const name = items.length === 0
    ? ""
    : items.length === 1 ? items[0].title : `${items[0].title} ve ${items.length - 1} sayfa daha`;
  return { name, items };
}

async function collect() {
  const info = await ChromeUtils.requestProcInfo();
  const tabs = tabIndex();
  const rows = [{ name: KIND.browser[0], kind: KIND.browser[1], bytes: info.residentUniqueSize || info.memory || 0, pid: info.pid }];
  for (const c of info.children ?? []) {
    const [label, kind] = kindOf(c.type);
    const isPage = kind === "Sekme" && c.type !== "file";
    const d = isPage ? describe(c, tabs) : { name: "", items: [] };
    const bytes = c.residentUniqueSize || c.memory || 0;
    const only = d.items.length === 1 ? d.items[0] : null;
    rows.push({ name: d.name || label, kind, bytes, pid: c.pid, tab: only?.tab, win: only?.win });
  }
  return { rows, total: rows.reduce((s, r) => s + r.bytes, 0) };
}

function usageCard() {
  const total = h("b", { text: "…" });
  const sub = h("small", { text: "" });
  const tbody = h("tbody");
  const table = h("table", { class: "memtable" },
    h("thead", {}, h("tr", {}, h("th", { text: "Süreç" }), h("th", { text: "Tür" }), h("th", { class: "num", text: "Bellek" }), h("th", { class: "act" }))),
    tbody);
  const wrap = h("div", {}, h("div", { class: "memtotal" }, total, sub), table);
  let busy = false;
  let first = true;

  async function tick() {
    // Yalnız görünürken ölç: arka planda ya da arama sonuçlarında gizliyken süreçlere sorma.
    if (busy || !wrap.isConnected || document.visibilityState !== "visible" || (wrap.checkVisibility && !wrap.checkVisibility())) return;
    busy = true;
    try {
      const { rows, total: sum } = await collect();
      rows.sort((a, b) => b.bytes - a.bytes);
      const max = rows[0]?.bytes || 1;
      total.textContent = MB(sum);
      sub.textContent = `${rows.length} süreç, her birinin yalnız kendine ayrılmış (özel) belleği`;
      tbody.replaceChildren(...rows.slice(0, 14).map(r => h("tr", {},
        h("td", { class: "name", title: r.name },
          r.name, h("span", { class: "bar", style: `width:${Math.max(2, Math.round((r.bytes / max) * 100))}%` })),
        h("td", { class: "kind", text: r.kind }),
        h("td", { class: "num", text: MB(r.bytes) }),
        h("td", { class: "act" }, r.tab && !r.tab.selected && r.tab.linkedPanel
          ? btn("Uyut", () => {
            try {
              if (!r.win.gBrowser.discardBrowser(r.tab)) notify("Bu sekme şu an uyutulamıyor", false);
            } catch (e) { notify("Uyutulamadı: " + e.message, false); }
            setTimeout(tick, 400);
          }) : null))));
      if (rows.length > 14) tbody.append(h("tr", {}, h("td", { colspan: 4, class: "kind", text: `ve ${rows.length - 14} süreç daha` })));
    } catch (e) {
      sub.textContent = "Süreç bilgisi alınamadı: " + (e?.message ?? e);
    } finally {
      busy = false;
    }
  }
  // İlk çizim hemen, sonra 3 sn'de bir; sayfa/bölüm gizlenince tick hiçbir şey yapmaz, bölüm kapanınca zamanlayıcı da gider.
  const first_ = setTimeout(tick, 0);
  const iv = setInterval(tick, 3000);
  document.addEventListener("visibilitychange", tick);
  onDispose(() => { clearTimeout(first_); clearInterval(iv); document.removeEventListener("visibilitychange", tick); });
  const c = card("Bellek kullanımı", wrap);
  c.dataset.keywords = "bellek kullanımı süreç tablo ram canlı toplam hangi sekme çok bellek yiyen";
  return c;
}

// ---------------------------------------------------------------- asla uyutma listesi
function neverBox() {
  const list = h("div", { class: "perms neverlist" });
  const input = h("input", { type: "text", class: "grow", placeholder: "ornek.com", spellcheck: "false", "aria-label": "Uyutulmayacak site" });
  const paint = () => {
    const sites = neverSites();
    list.replaceChildren(...(sites.length ? sites.map(s => h("div", { class: "perm" },
      h("span", { class: "host", text: s }),
      h("button", { type: "button", class: "iconbtn", title: "Listeden çıkar", "aria-label": `${s} sitesini listeden çıkar`,
        onclick: () => setNeverSites(neverSites().filter(x => x !== s)) }, icon("close", 14))))
      : [h("p", { class: "hint", text: "Liste boş. Sitedeyken komut paletinde (Ctrl K) \"Bu siteyi asla uyutma\" de ya da buraya yaz." })]));
  };
  const add = () => {
    const v = input.value.trim();
    if (!v) return;
    const before = neverSites();
    const after = setNeverSites([...before, v]);
    if (after.length === before.length) notify("Bu site zaten listede", false);
    input.value = "";
  };
  input.addEventListener("keydown", e => e.key === "Enter" && add());
  watch(NEVER_PREF, paint);
  paint();
  return h("div", { class: "stackbox" }, h("div", { class: "addrow" }, input, btn("Ekle", add, "", "plus")), list);
}

export function bellek() {
  ensureStyle();
  const win = () => chromeWin();
  const free = btn("Şimdi boşalt", () => {
    const n = win()?.Rigel?.memory?.freeNow?.() ?? 0;
    notify(n ? `${n} sekme uyutuldu, bellek boşaltılıyor` : "Bellek boşaltılıyor");
  }, "soft", "moon");
  const dedupe = btn("Yinelenenleri kapat", () => {
    const n = win()?.Rigel?.memory?.closeDuplicates?.() ?? 0;
    notify(n ? `${n} yinelenen sekme kapatıldı` : "Yinelenen sekme yok");
  }, "soft", "close");
  return [
    usageCard(),
    card("Otomatik uyutma",
      row({ id: "autoUnload", label: "Kullanılmayan sekmeleri uyut", desc: "Seçtiğin süre boyunca açılmayan sekmelerin belleği boşaltılır; başlığı kalır, tıklayınca yeniden yüklenir. Seçili, sabitlenmiş, ses çalan, resim içinde resim, formu doldurulmuş sekmeler ve web uygulamaları uyutulmaz.",
        keywords: "uyut otomatik kullanılmayan sekme bellek ram süre dakika unload", stack: true,
        control: seg([[0, "Kapalı"], [5, "5 dk"], [10, "10 dk"], [30, "30 dk"], [60, "1 saat"], [120, "2 saat"]], {
          get: () => getPref(MINUTES_PREF, DEFAULT_MINUTES), set: v => setPref(MINUTES_PREF, +v), names: [MINUTES_PREF],
        }) }),
      row({ id: "unloadLow", label: "Bellek azalınca da uyut", desc: "Sistem belleği azaldığında en az kullanılan sekmeler süreden bağımsız uyutulur. Ses çalan sekmeler uyutulmaz.",
        keywords: "bellek azalınca düşük ram uyut unload low memory", control: toggle("browser.tabs.unloadOnLowMemory") }),
      row({ id: "neverSleep", label: "Asla uyutma listesi", desc: "Bu sitelerin sekmeleri (alt alan adları dahil) hiçbir zaman uyutulmaz; ör. e-posta, sohbet, canlı pano.",
        keywords: "asla uyutma liste site hariç istisna beyaz liste never sleep", control: neverBox(), stack: true })),
    card("Bellek tasarrufu",
      row({ id: "saver", label: "Bellek tasarrufu kademesi", restart: true, stack: true,
        desc: "Dengeli: site yalıtımını korur, hazır bekleyen boş süreçleri kapatır ve resim/geri-ileri önbelleklerini kısar. Agresif: bilinmeyen siteler ortak süreçleri paylaşır (giriş yapılanlar yine ayrı kalır) ve önbellekler en aza iner.",
        keywords: "bellek tasarrufu ram düşür süreç yalıtım fission bfcache önbellek profil dengeli agresif",
        control: seg([["off", "Standart"], ["balanced", "Dengeli"], ["aggressive", "Agresif"]], {
          get: () => modeOf(), set: v => setMode(v), names: [MODE_PREF, SAVER_PREF],
        }) }),
      row({ id: "dedupeTabs", label: "Yinelenen sekmeleri temizle", desc: "Aynı adresten birden çok açık olan sekmelerin fazlalıklarını kapatır; seçili, sabitlenmiş, sesli ve formlu sekmeler korunur.",
        keywords: "yinelenen kopya sekme kapat temizle duplicate", control: dedupe }),
      row({ id: "freeNow", label: "Şimdi boşalt", desc: "Arka plandaki sekmeleri uyutur ve tüm süreçlerden kullanılmayan belleği geri ister.",
        keywords: "boşalt şimdi bellek temizle heap gc", control: free })),
  ];
}

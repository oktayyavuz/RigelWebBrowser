// Çalışma kiplerinin saf mantığı: alanlar, yerleşik kipler, geçiş planı, program ve minyatür yerleşimi.
// Tarayıcı API'si kullanmaz; store.sys.mjs, seçici ve ayar sayfası aynı işlevleri paylaşır.
//
// Bir kip yalnız belirttiği alanları değiştirir. Kipe girerken o alanların önceki değeri "taban" olarak saklanır,
// kipten çıkınca geri yazılır. Kipin dokunmadığı ayarlar hep kullanıcının kendi değeridir.

export const BASE_ID = "gunluk";

const LAYOUTS = ["ada", "dock", "komuta", "yanpanel", "klasik"];
const ACCENTS = ["rigel", "violet", "green", "orange", "pink", "teal", "indigo", "red", "amber", "lime", "slate"];

/** Tercihe yazılan alanlar. `def`, tercih hiç yazılmamışken geçerli değer. */
export const FIELDS = {
  layout: { pref: "rigel.layout", type: "string", values: LAYOUTS, def: "yanpanel" },
  compact: { pref: "rigel.compact", type: "bool", def: false },
  bookmarks: { pref: "browser.toolbars.bookmarks.visibility", type: "string", values: ["always", "newtab", "never"], def: "newtab" },
  rail: { pref: "rigel.webpanels.rail", type: "bool", def: false },
  quiet: { pref: "rigel.notifications.quiet", type: "bool", def: false },
  split: { pref: "rigel.split.ratio", type: "int", values: [33, 50, 67], def: 50 },
  theme: { pref: "rigel.theme", type: "string", values: ["dark", "light", "system"], def: "dark" },
  accent: { pref: "rigel.accent", type: "string", values: ACCENTS, def: "rigel" },
};

/** Tercih olmayan, kipe girerken pencerede yapılan işler. */
export const PANELS = ["none", "notes", "web"];
export const FOCUS_MINUTES = [0, 25, 50, 90];

export const BUILTIN = [
  { id: "gunluk", name: "Günlük", note: "Kendi ayarların. Öbür kiplerden çıkınca buraya dönersin.", set: {}, panel: "", focus: 0 },
  { id: "odak", name: "Odak", note: "Yalnız sayfa. Çerçeve gizli, site bildirimleri susar.",
    set: { layout: "ada", compact: true, bookmarks: "never", rail: false, quiet: true }, panel: "none", focus: 0 },
  { id: "arastirma", name: "Araştırma", note: "Solda sekmeler, sağda not paneli. Okurken not al.",
    set: { layout: "yanpanel", compact: false, bookmarks: "never", rail: false, split: 50 }, panel: "notes", focus: 0 },
  { id: "gelistirme", name: "Geliştirme", note: "Yer imleri hep açık, bölünce sayfa geniş, belge dar.",
    set: { layout: "klasik", compact: false, bookmarks: "always", split: 67 }, panel: "none", focus: 0 },
  { id: "iletisim", name: "İletişim", note: "Mesaj panelleri sağda açık, bildirimler gelir.",
    set: { layout: "yanpanel", compact: false, bookmarks: "never", rail: true, quiet: false }, panel: "web", focus: 0 },
  { id: "izleme", name: "İzleme", note: "Çubuklar gizli, dock altta. Koyu tema, sessiz bildirim.",
    set: { layout: "dock", compact: true, bookmarks: "never", rail: false, quiet: true, theme: "dark" }, panel: "none", focus: 0 },
];
const BUILTIN_IDS = new Set(BUILTIN.map(m => m.id));
export const isBuiltin = id => BUILTIN_IDS.has(id);

export function validValue(key, v) {
  const f = FIELDS[key];
  if (!f) return false;
  if (f.type === "bool") return typeof v === "boolean";
  return f.values.includes(v);
}

/** Dışarıdan gelen (tercih, yedek) kip kaydını temizler; kullanılamazsa null. */
export function cleanMode(m) {
  if (!m || typeof m !== "object" || typeof m.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(m.id)) return null;
  const set = {};
  if (m.set && typeof m.set === "object") {
    for (const k of Object.keys(FIELDS)) if (Object.hasOwn(m.set, k) && validValue(k, m.set[k])) set[k] = m.set[k];
  }
  return {
    id: m.id,
    name: String(m.name ?? "").trim().slice(0, 40) || "Adsız kip",
    note: String(m.note ?? "").trim().slice(0, 120),
    set: m.id === BASE_ID ? {} : set,
    panel: PANELS.includes(m.panel) ? m.panel : "",
    focus: FOCUS_MINUTES.includes(m.focus) ? m.focus : 0,
  };
}

/** Kayıtlı değişiklikleri yerleşiklerin üstüne koyar; kullanıcının kipleri sona eklenir. */
export function mergeModes(saved) {
  const list = (Array.isArray(saved) ? saved : []).map(cleanMode).filter(Boolean);
  const byId = new Map(list.map(m => [m.id, m]));
  const out = BUILTIN.map(b => (b.id !== BASE_ID && byId.has(b.id) ? { ...byId.get(b.id), changed: true } : { ...b, set: { ...b.set } }));
  for (const m of byId.values()) if (!BUILTIN_IDS.has(m.id)) out.push({ ...m, own: true });
  return out;
}

/**
 * Bir kipten ötekine geçişte yazılacak değerler.
 *   next     hedef kip            base  { alan: değer | null }  (null: tercih daha önce yazılmamıştı)
 *   current  { alan: değer | null }  şu anki değerler
 * Döner: { write: { alan: değer | null }, base }
 */
export function planSwitch(next, base, current) {
  const write = {};
  const keep = {};
  for (const k of Object.keys(base ?? {})) {
    if (!FIELDS[k]) continue;
    if (Object.hasOwn(next.set, k)) keep[k] = base[k];
    else write[k] = base[k];
  }
  for (const [k, v] of Object.entries(next.set)) {
    if (!Object.hasOwn(keep, k)) keep[k] = current[k] ?? null;
    if (current[k] !== v) write[k] = v;
  }
  return { write, base: keep };
}

/** Kip açıkken elle değiştirilen alanlar: { alan: şimdiki değer }. */
export function drift(mode, current) {
  const out = {};
  for (const [k, v] of Object.entries(mode?.set ?? {})) {
    const now = current[k] ?? FIELDS[k].def;
    if (now !== v) out[k] = now;
  }
  return out;
}

export function slug(name, taken = []) {
  const map = { ı: "i", ş: "s", ğ: "g", ü: "u", ö: "o", ç: "c" };
  const s = String(name).toLocaleLowerCase("tr").replace(/[ışğüöç]/g, c => map[c])
    .normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "kip";
  let id = s;
  for (let i = 2; taken.includes(id) || BUILTIN_IDS.has(id); i++) id = `${s}-${i}`;
  return id;
}

// ---- Program ------------------------------------------------------------------------------------------------------

export const toMinutes = t => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
};

/** Kural: { mode, days: [0..6] (0 = pazar), from: "09:00", to: "18:00" }. Gece yarısını aşan aralık olabilir. */
export function cleanRule(r) {
  const from = toMinutes(r?.from);
  const to = toMinutes(r?.to);
  const days = [...new Set(Array.isArray(r?.days) ? r.days : [])].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (typeof r?.mode !== "string" || from < 0 || to < 0 || from === to || !days.length) return null;
  return { mode: r.mode, days, from: r.from, to: r.to };
}

/** Verilen anda geçerli kuralın sırası; yoksa -1. Çakışmada listede önce gelen kazanır. */
export function activeRule(rules, date) {
  const now = date.getHours() * 60 + date.getMinutes();
  const day = date.getDay();
  const prev = (day + 6) % 7;
  return rules.findIndex(r => {
    const a = toMinutes(r.from);
    const b = toMinutes(r.to);
    if (a < b) return r.days.includes(day) && now >= a && now < b;
    return (r.days.includes(day) && now >= a) || (r.days.includes(prev) && now < b);
  });
}

/** Bir sonraki olası sınıra (herhangi bir kuralın başı ya da sonu) kadar geçecek milisaniye; kural yoksa 0. */
export function msToBoundary(rules, date) {
  if (!rules.length) return 0;
  const now = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
  let best = 86400;
  for (const r of rules) {
    for (const t of [r.from, r.to]) {
      const left = (toMinutes(t) * 60 - now + 86400) % 86400 || 86400;
      best = Math.min(best, left);
    }
  }
  return best * 1000;
}

// ---- Minyatür -----------------------------------------------------------------------------------------------------

/** Kipin sonucu nasıl görünür: şu anki tabanın üstüne kipin alanları. */
export const effective = (mode, base = {}) => {
  const out = {};
  for (const [k, f] of Object.entries(FIELDS)) out[k] = mode.set[k] ?? base[k] ?? f.def;
  return out;
};

const R = (x, y, w, h) => ({ x, y, w, h });

/**
 * Pencere minyatürünün parçaları, yüzde olarak: { parça: { x, y, w, h } | null }. Parça sayısı her düzende aynıdır,
 * böylece bir kipten ötekine geçerken kutular yeni yerine kayabilir.
 */
export function scene(state, panel = "") {
  const { layout, compact, rail, bookmarks } = state;
  const s = { bar: null, tabs: null, address: null, dock: null, side: null, marks: null, page: null, panel: null, rail: null };
  let top = 0;
  let left = 0;
  const thin = 2.5;

  if (layout === "yanpanel") {
    s.side = compact ? R(0, 0, 1.6, 100) : R(0, 0, 21, 100);
    if (!compact) {
      s.address = R(2, 4, 17, 7);
      s.tabs = R(2, 15, 17, 34);
    }
    left = compact ? 1.6 : 21;
  } else if (compact) {
    s.bar = R(0, 0, 100, thin);
    top = thin;
    if (layout === "dock") s.dock = R(37, 97.5, 26, thin);
  } else if (layout === "ada") {
    s.bar = R(0, 0, 100, 13);
    s.address = R(34, 3, 32, 7);
    s.tabs = R(9, 4.5, 18, 4);
    top = 13;
  } else if (layout === "dock") {
    s.bar = R(0, 0, 100, 6);
    s.dock = R(29, 85, 42, 10);
    s.tabs = R(32, 88, 16, 4);
    s.address = R(52, 88, 16, 4);
    top = 6;
  } else if (layout === "komuta") {
    s.bar = R(0, 0, 100, 11);
    s.address = R(20, 2.5, 60, 6);
    top = 11;
  } else {
    s.bar = R(0, 0, 100, 19);
    s.tabs = R(2, 2.5, 46, 6);
    s.address = R(14, 11, 72, 6);
    top = 19;
  }

  if (bookmarks === "always" && !compact) {
    s.marks = R(left + 2, top + 1.5, 34, 3);
    top += 6;
  }
  let right = 100;
  if (rail) {
    s.rail = R(right - 5, top, 5, 100 - top);
    right -= 5;
  }
  if (panel === "notes" || panel === "web") {
    s.panel = R(right - 27, top, 27, 100 - top);
    right -= 27;
  }
  s.page = R(left, top, right - left, 100 - top);
  return s;
}

const LAYOUT_NAMES = { ada: "Ada", dock: "Yörünge Dock", komuta: "Komuta", yanpanel: "Yan Panel", klasik: "Klasik" };

/** Kipin değiştirdiği şeyler, kısa sözcüklerle. */
export function summary(mode) {
  const { set, panel, focus } = mode;
  const out = [];
  if (set.layout) out.push(`${LAYOUT_NAMES[set.layout]} düzeni`);
  if (set.compact === true) out.push("Kompakt");
  if (set.bookmarks === "always") out.push("Yer imi çubuğu açık");
  if (set.bookmarks === "never") out.push("Yer imi çubuğu gizli");
  if (set.rail === true && panel !== "web") out.push("Web paneli şeridi");
  if (panel === "notes") out.push("Not paneli");
  if (panel === "web") out.push("Web paneli açık");
  if (set.quiet === true) out.push("Bildirimler sessiz");
  if (set.split === 67) out.push("Bölünce 67 / 33");
  if (set.split === 33) out.push("Bölünce 33 / 67");
  if (set.theme === "dark") out.push("Koyu tema");
  if (set.theme === "light") out.push("Açık tema");
  if (set.accent) out.push("Kendi vurgu rengi");
  if (focus) out.push(`${focus} dk odak oturumu`);
  return out;
}

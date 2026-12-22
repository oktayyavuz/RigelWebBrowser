// Çalışma kiplerinin tek örnek deposu: kayıt, geçiş, program. Pencereler "rigel-modes-changed" konusunu dinler.
//
//   rigel.modes            JSON  değiştirilen yerleşikler ve kullanıcının kipleri
//   rigel.modes.active     etkin kip (boş = Günlük)
//   rigel.modes.base       JSON  kipe girmeden önceki değerler (yalnız kipin dokunduğu alanlar)
//   rigel.modes.source     "manual" | "schedule" | "space:<id>": kipi kimin açtığı
//   rigel.modes.schedule   JSON  [{ mode, days, from, to }]
//   rigel.modes.spaces     JSON  { alanKimliği: kipKimliği }

import {
  BASE_ID, FIELDS, activeRule, cleanMode, cleanRule, drift, isBuiltin, mergeModes, msToBoundary, planSwitch, slug,
} from "chrome://userscripts/content/modes/core.mjs";
import { clearTimeout, setTimeout } from "resource://gre/modules/Timer.sys.mjs";

export const TOPIC = "rigel-modes-changed";
const P = Services.prefs;
const PREF = {
  list: "rigel.modes", active: "rigel.modes.active", base: "rigel.modes.base", source: "rigel.modes.source",
  schedule: "rigel.modes.schedule", spaces: "rigel.modes.spaces",
};

function readJSON(name, fallback) {
  try {
    return JSON.parse(P.getStringPref(name, "")) ?? fallback;
  } catch {
    return fallback;
  }
}
const writeJSON = (name, v) => P.setStringPref(name, JSON.stringify(v));

/** Alanın tercihteki değeri; kullanıcı hiç yazmadıysa null. */
function readField(key) {
  const f = FIELDS[key];
  if (!P.prefHasUserValue(f.pref)) return null;
  try {
    if (f.type === "bool") return P.getBoolPref(f.pref);
    if (f.type === "int") return P.getIntPref(f.pref);
    return P.getStringPref(f.pref);
  } catch {
    return null;
  }
}

/** Alanın geçerli değeri (kullanıcı değeri, yoksa tercihin varsayılanı). */
function effectiveField(key) {
  const f = FIELDS[key];
  try {
    if (f.type === "bool") return P.getBoolPref(f.pref, f.def);
    if (f.type === "int") return P.getIntPref(f.pref, f.def);
    return P.getStringPref(f.pref, f.def);
  } catch {
    return f.def;
  }
}

function writeField(key, v) {
  const f = FIELDS[key];
  if (v === null || v === undefined) P.clearUserPref(f.pref);
  else if (f.type === "bool") P.setBoolPref(f.pref, v);
  else if (f.type === "int") P.setIntPref(f.pref, v);
  else P.setStringPref(f.pref, v);
}

const rawFields = () => Object.fromEntries(Object.keys(FIELDS).map(k => [k, readField(k)]));

let timer = 0;
let lastRule = null; // henüz bakılmadı: açılışta programdan kalan kip de kapanabilsin

export const Modes = {
  list: () => mergeModes(readJSON(PREF.list, [])),
  get(id) {
    return this.list().find(m => m.id === id) ?? null;
  },
  activeId() {
    const id = P.getStringPref(PREF.active, "");
    return id && this.get(id) ? id : BASE_ID;
  },
  active() {
    return this.get(this.activeId());
  },
  source: () => P.getStringPref(PREF.source, "manual"),

  /** Şu anki geçerli değerler ve kipsiz halin değerleri. */
  current: () => Object.fromEntries(Object.keys(FIELDS).map(k => [k, effectiveField(k)])),
  baseState() {
    const base = readJSON(PREF.base, {});
    const now = this.current();
    for (const [k, v] of Object.entries(base)) if (FIELDS[k]) now[k] = v ?? FIELDS[k].def;
    return now;
  },
  drift() {
    return drift(this.active(), this.current());
  },

  /** Kipe geçer. Döner: { mode, changed }. */
  apply(id, { source = "manual" } = {}) {
    const next = this.get(id);
    if (!next) throw new Error(`Kip bulunamadı: ${id}`);
    const prev = this.activeId();
    const { write, base } = planSwitch(next, readJSON(PREF.base, {}), rawFields());
    // Taban önce yazılır: yarıda kesilirse kullanıcının ayarı yine bulunur.
    writeJSON(PREF.base, base);
    P.setStringPref(PREF.active, id === BASE_ID ? "" : id);
    P.setStringPref(PREF.source, source);
    for (const [k, v] of Object.entries(write)) {
      // Kipin kendi değeri varsayılanla aynıysa bile yazılır; tabandan dönen null tercihi temizler.
      try {
        writeField(k, v);
      } catch (e) {
        dump(`[rigel] kip alanı yazılamadı (${k}): ${e}\n`);
      }
    }
    Services.obs.notifyObservers(null, TOPIC, JSON.stringify({ id, prev, source }));
    return { mode: next, changed: prev !== id };
  },

  /** Kipi kaydeder (yeni ya da değişmiş). Etkin kipse yeni değerler hemen uygulanır. */
  save(mode) {
    const m = cleanMode(mode);
    if (!m || m.id === BASE_ID) throw new Error("Bu kip kaydedilemez");
    const saved = readJSON(PREF.list, []).filter?.(x => x?.id !== m.id) ?? [];
    const at = (readJSON(PREF.list, []) ?? []).findIndex?.(x => x?.id === m.id) ?? -1;
    if (at >= 0) saved.splice(at, 0, m);
    else saved.push(m);
    writeJSON(PREF.list, saved);
    if (this.activeId() === m.id) this.apply(m.id, { source: this.source() });
    else this.changed();
    return m;
  },

  /** Şu anki halden yeni kip. */
  create(name, { panel = "none", from = this.current() } = {}) {
    const id = slug(name, this.list().map(m => m.id));
    const { layout, compact, bookmarks, rail, quiet, split } = from;
    return this.save({ id, name, note: "", set: { layout, compact, bookmarks, rail, quiet, split }, panel, focus: 0 });
  },

  /** Kip açıkken elle yapılan değişiklikleri o kipe yazar. */
  keepDrift() {
    const m = this.active();
    const d = this.drift();
    if (m.id === BASE_ID || !Object.keys(d).length) return null;
    return this.save({ ...m, set: { ...m.set, ...d } });
  },

  /** Kullanıcının kipini siler; değiştirilmiş yerleşiği ilk haline döndürür. */
  remove(id) {
    if (this.activeId() === id && !isBuiltin(id)) this.apply(BASE_ID);
    writeJSON(PREF.list, (readJSON(PREF.list, []) ?? []).filter(x => x?.id !== id));
    if (!isBuiltin(id)) {
      this.setSchedule(this.schedule().filter(r => r.mode !== id));
      const map = this.spaceMap();
      for (const [s, m] of Object.entries(map)) if (m === id) delete map[s];
      writeJSON(PREF.spaces, map);
    }
    if (this.activeId() === id) this.apply(id, { source: this.source() });
    else this.changed();
  },

  changed() {
    Services.obs.notifyObservers(null, TOPIC, JSON.stringify({ id: this.activeId(), prev: this.activeId(), source: "edit" }));
  },

  // ---- Alanlar ----
  spaceMap() {
    const v = readJSON(PREF.spaces, {});
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  },
  bindSpace(spaceId, modeId) {
    const map = this.spaceMap();
    if (modeId && this.get(modeId)) map[spaceId] = modeId;
    else delete map[spaceId];
    writeJSON(PREF.spaces, map);
    this.changed();
  },
  /** Alana geçilince: bağlı kip açılır; bağsız alana geçince alanın açtığı kip kapanır. */
  onSpace(spaceId) {
    const want = this.spaceMap()[spaceId];
    if (want && this.get(want)) {
      if (this.activeId() !== want) return this.apply(want, { source: `space:${spaceId}` });
    } else if (this.source().startsWith("space:") && this.activeId() !== BASE_ID) {
      return this.apply(BASE_ID, { source: "manual" });
    }
    return null;
  },

  // ---- Program ----
  schedule: () => (readJSON(PREF.schedule, []) ?? []).map?.(cleanRule).filter(Boolean) ?? [],
  setSchedule(rules) {
    writeJSON(PREF.schedule, rules.map(cleanRule).filter(Boolean));
    lastRule = null;
    this.tick();
  },
  /** Yalnız kural değişince karışır: elle seçilen kip bir sonraki sınıra kadar durur. */
  tick() {
    clearTimeout(timer);
    timer = 0;
    const rules = this.schedule();
    const at = activeRule(rules, new Date());
    if (at !== lastRule) {
      lastRule = at;
      if (at >= 0 && this.get(rules[at].mode)) {
        if (this.activeId() !== rules[at].mode) this.apply(rules[at].mode, { source: "schedule" });
      } else if (this.source() === "schedule" && this.activeId() !== BASE_ID) {
        this.apply(BASE_ID, { source: "manual" });
      }
    }
    // Uykudan uyanan makinede sayaç geride kalabilir; en geç on dakikada bir yeniden bakılır.
    const wait = msToBoundary(rules, new Date());
    if (wait) timer = setTimeout(() => this.tick(), Math.min(wait + 500, 600000));
  },
  start() {
    if (!timer) this.tick();
  },
};

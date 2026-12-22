// Not deposu: uygulama başına tek örnek, bütün pencereler aynı veriyi görür. Profilde rigel-notes.json.
// Değişiklik bellekte hemen, diskte en geç yarım saniye sonra; kapanışta bekleyen yazma tamamlanmadan profil kapanmaz.
// Her değişiklik "rigel-notes-changed" konusuyla duyurulur: data = JSON { id, key, kind, from }.

import {
  addNote, addSource, byRecent, emptyData, findNote, GENERAL, isEmpty, normalizeData,
} from "chrome://userscripts/content/notes/model.mjs";
import { DeferredTask } from "resource://gre/modules/DeferredTask.sys.mjs";

export const TOPIC = "rigel-notes-changed";
const DELAY = 500;
const path = PathUtils.join(PathUtils.profileDir, "rigel-notes.json");

let data = emptyData();
let locked = false; // dosya okunamadı: üstüne yazılmaz
let failed = false;

const task = new DeferredTask(write, DELAY, 0);

async function write() {
  if (locked) return;
  try {
    await IOUtils.writeJSON(path, data, { tmpPath: path + ".tmp" });
    failed = false;
  } catch (e) {
    dump(`[rigel] notlar kaydedilemedi: ${e}\n`);
    if (!failed) Services.obs.notifyObservers(null, TOPIC, JSON.stringify({ kind: "error" }));
    failed = true;
  }
}

async function load() {
  let raw;
  try {
    raw = await IOUtils.readJSON(path);
  } catch (e) {
    if (DOMException.isInstance(e) && e.name === "NotFoundError") return;
    if (!(e instanceof SyntaxError) && e?.name !== "SyntaxError") {
      locked = true;
      dump(`[rigel] notlar okunamadı: ${e}\n`);
      return;
    }
  }
  const clean = normalizeData(raw);
  if (clean) {
    data = clean;
    return;
  }
  // Bozuk dosya silinmez, kenara alınır.
  try {
    await IOUtils.move(path, path.replace(/\.json$/, `-bozuk-${Date.now()}.json`));
  } catch {
    locked = true;
  }
}

function changed(id, key, kind, from = "") {
  if (!task.isFinalized) task.arm();
  Services.obs.notifyObservers(null, TOPIC, JSON.stringify({ id, key, kind, from }));
}

const ready = load();
IOUtils.profileBeforeChange.addBlocker("Rigel: notları kaydet", async () => {
  await ready;
  await task.finalize();
});

export const Notes = {
  ready,
  path,
  get readable() {
    return !locked;
  },
  notebooks: () => Object.entries(data.notebooks).map(([key, nb]) => ({ key, name: nb.name, count: nb.notes.length })),
  list: key => [...(data.notebooks[key]?.notes ?? [])].sort(byRecent),
  get: id => findNote(data, id)?.note ?? null,
  keyOf: id => findNote(data, id)?.key ?? null,

  create(key, { name, text, from } = {}) {
    const note = addNote(data, key, { name, text });
    changed(note.id, key, "list", from);
    return note;
  },
  setText(id, text, from) {
    const f = findNote(data, id);
    if (!f || f.note.text === text) return;
    f.note.text = text;
    f.note.updated = Date.now();
    changed(id, f.key, "text", from);
  },
  addSource(id, source, from) {
    const f = findNote(data, id);
    if (!f || !addSource(f.note, source)) return false;
    changed(id, f.key, "sources", from);
    return true;
  },
  removeSource(id, url, from) {
    const f = findNote(data, id);
    const i = f?.note.sources.findIndex(s => s.url === url) ?? -1;
    if (i < 0) return;
    f.note.sources.splice(i, 1);
    changed(id, f.key, "sources", from);
  },
  /** Siler; dönen kayıt restore() ile aynı yerine geri konur. */
  remove(id, from) {
    const f = findNote(data, id);
    if (!f) return null;
    const nb = data.notebooks[f.key];
    nb.notes.splice(f.index, 1);
    changed(id, f.key, "list", from);
    return { ...f, name: nb.name };
  },
  restore({ key, index, note, name }, from) {
    if (findNote(data, note.id)) return;
    const nb = (data.notebooks[key] ??= { name, notes: [] });
    nb.notes.splice(Math.min(index, nb.notes.length), 0, note);
    changed(note.id, key, "list", from);
  },
  move(id, key, name, from) {
    const f = findNote(data, id);
    if (!f || f.key === key) return;
    data.notebooks[f.key].notes.splice(f.index, 1);
    const nb = (data.notebooks[key] ??= { name: name || "Alan", notes: [] });
    nb.notes.push(f.note);
    changed(id, key, "list", from);
  },
  /** Boş bırakılan notu iz bırakmadan kaldırır. */
  prune(id, from) {
    const f = findNote(data, id);
    if (f && isEmpty(f.note)) this.remove(id, from);
  },
  rename(key, name) {
    const nb = data.notebooks[key];
    if (key === GENERAL || !nb || !name || nb.name === name) return;
    nb.name = name;
    changed("", key, "list");
  },
};

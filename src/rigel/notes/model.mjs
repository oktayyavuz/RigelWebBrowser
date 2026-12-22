// Notların saf mantığı: veri biçimi, başlık/özet, onay kutuları, alıntı, arama ve Markdown.
// Tarayıcı API'si kullanmaz; store.sys.mjs ve panel aynı işlevleri paylaşır.
//
//   { version: 1, notebooks: { "genel" | "space:<alan>": { name, notes: [
//       { id, text, sources: [{ url, title, at }], created, updated } ] } } }

export const VERSION = 1;
export const GENERAL = "genel";
export const spaceKey = id => `space:${id}`;

export const isWebUrl = u => /^https?:\/\//i.test(String(u ?? ""));
export const emptyData = () => ({ version: VERSION, notebooks: { [GENERAL]: { name: "Genel", notes: [] } } });

let seq = 0;
export const newId = () => `n-${Date.now().toString(36)}-${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const time = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);

function normalizeNote(n, seen) {
  if (!n || typeof n !== "object" || typeof n.text !== "string") return null;
  const created = time(n.created, Date.now());
  const urls = new Set();
  const sources = (Array.isArray(n.sources) ? n.sources : []).filter(s => isWebUrl(s?.url) && !urls.has(s.url) && urls.add(s.url))
    .map(s => ({ url: s.url, title: String(s.title ?? ""), at: time(s.at, created) }));
  const id = typeof n.id === "string" && n.id && !seen.has(n.id) ? n.id : newId();
  seen.add(id);
  return { id, text: n.text, sources, created, updated: time(n.updated, created) };
}

/** Diskten okunanı geçerli biçime getirir; tanınmayan parçalar atılır. Biçim hiç tanınmıyorsa null. */
export function normalizeData(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !raw.notebooks || typeof raw.notebooks !== "object") return null;
  const data = emptyData();
  const seen = new Set();
  for (const [key, nb] of Object.entries(raw.notebooks)) {
    if (key !== GENERAL && !/^space:./.test(key)) continue;
    const notes = (Array.isArray(nb?.notes) ? nb.notes : []).map(n => normalizeNote(n, seen)).filter(Boolean);
    data.notebooks[key] = { name: key === GENERAL ? "Genel" : String(nb?.name || "Alan"), notes };
  }
  return data;
}

// --- Başlık, özet -----------------------------------------------------------------------
const bare = line => line.replace(/^\s*(?:#{1,6}\s+|>\s?|[-*]\s+\[[ xX]\]\s*|[-*]\s+)+/, "").trim();
const lines = text => text.split("\n").map(bare).filter(Boolean);

export function titleOf(note) {
  const first = lines(note.text)[0] || note.sources[0]?.title || "";
  return first.length > 80 ? first.slice(0, 79).trimEnd() + "…" : first || "Boş not";
}
export const snippetOf = note => lines(note.text).slice(1, 4).join(" ").slice(0, 160);
export const isEmpty = note => !note.text.trim() && !note.sources.length;

// --- Onay kutuları ----------------------------------------------------------------------
const BOX = /^(\s*[-*]\s+\[)([ xX])(\])/;

export function checks(text) {
  let done = 0, total = 0;
  for (const l of text.split("\n")) {
    const m = BOX.exec(l);
    if (!m) continue;
    total++;
    if (m[2] !== " ") done++;
  }
  return { done, total };
}

const lineStart = (text, pos) => text.lastIndexOf("\n", pos - 1) + 1;
const lineEnd = (text, pos) => {
  const i = text.indexOf("\n", pos);
  return i < 0 ? text.length : i;
};

/** İmlecin satırındaki kutuyu çevirir: { from, to, insert }; kutu yoksa null. inBox: yalnız imleç kutunun üstündeyse. */
export function toggleCheck(text, pos, { inBox = false } = {}) {
  const start = lineStart(text, pos);
  const m = BOX.exec(text.slice(start, lineEnd(text, pos)));
  if (!m) return null;
  const at = start + m[1].length;
  if (inBox && (pos < at - 1 || pos > at + 2)) return null;
  return { from: at, to: at + 1, insert: m[2] === " " ? "x" : " " };
}

/** Seçili satırları onay kutusuna çevirir; hepsi zaten kutuysa kutuları kaldırır. */
export function toggleBoxes(text, start, end) {
  const from = lineStart(text, start);
  const to = lineEnd(text, Math.max(start, end > start && text[end - 1] === "\n" ? end - 1 : end));
  const rows = text.slice(from, to).split("\n");
  const filled = rows.filter(l => l.trim());
  const all = filled.length > 0 && filled.every(l => BOX.test(l));
  const insert = rows.map(l => {
    if (all) return l.replace(/^(\s*)[-*]\s+\[[ xX]\]\s?/, "$1");
    if (BOX.test(l) || (!l.trim() && rows.length > 1)) return l;
    return l.replace(/^(\s*)(?:[-*]\s+)?/, "$1- [ ] ");
  }).join("\n");
  return { from, to, insert };
}

/** Enter: listeyi sürdürür; boş maddede listeden çıkar. Liste satırı değilse null (olağan Enter). */
export function continueList(text, pos) {
  const start = lineStart(text, pos);
  const line = text.slice(start, lineEnd(text, pos));
  const m = /^(\s*)([-*])\s+(\[[ xX]\]\s*)?/.exec(line);
  if (!m || pos < start + m[0].length) return null;
  if (!line.slice(m[0].length).trim()) return { from: start, to: start + line.length, insert: "" };
  return { from: pos, to: pos, insert: `\n${m[1]}${m[2]} ${m[3] ? "[ ] " : ""}` };
}

// --- Alıntı ve kaynak -------------------------------------------------------------------
export function quoteBlock(selection, source = null) {
  const body = String(selection ?? "").replace(/\r\n?/g, "\n").trim().replace(/\n{3,}/g, "\n\n");
  if (!body) return "";
  const quoted = body.split("\n").map(l => `> ${l.trim()}`.trimEnd()).join("\n");
  return source?.title ? `${quoted}\n— ${source.title}` : quoted;
}

export function appendBlock(text, block) {
  const base = text.trimEnd();
  return (base ? base + "\n\n" : "") + block + "\n";
}

// --- Arama ------------------------------------------------------------------------------
export const fold = s => String(s ?? "").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");

export function noteMatches(note, query) {
  const hay = fold(note.text + "\n" + note.sources.map(s => `${s.title} ${s.url}`).join("\n"));
  return fold(query).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}
export const byRecent = (a, b) => b.updated - a.updated || b.created - a.created;

// --- Markdown ---------------------------------------------------------------------------
const mdText = s => String(s).replace(/\s+/g, " ").trim().replace(/([\\[\]])/g, "\\$1");
const mdUrl = u => String(u).replace(/[()\s]/g, c => ({ "(": "%28", ")": "%29" })[c] ?? encodeURIComponent(c));

export function noteMarkdown(note, level = 2) {
  const parts = [note.text.trim()];
  if (note.sources.length) {
    parts.push(`${"#".repeat(level)} Kaynaklar\n\n${note.sources.map(s => `- [${mdText(s.title || s.url)}](${mdUrl(s.url)})`).join("\n")}`);
  }
  return parts.filter(Boolean).join("\n\n") + "\n";
}

/** Başlık satırı notun ilk satırıysa gövdede yinelenmez. */
export function notebookMarkdown(name, notes) {
  return [`# ${name}\n`, ...notes.map(n => {
    const title = titleOf(n);
    const rows = n.text.trim().split("\n");
    const text = bare(rows[0]) === title && !BOX.test(rows[0]) ? rows.slice(1).join("\n") : n.text;
    return `## ${title}\n\n${noteMarkdown({ ...n, text }, 3)}`;
  })].join("\n");
}

export function fileName(title) {
  const s = String(title).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").slice(0, 60).trim();
  return (s || "not") + ".md";
}

// --- Değişiklikler (veri üstünde) ---------------------------------------------------------
export function addNote(data, key, { name = "", text = "", now = Date.now() } = {}) {
  const nb = (data.notebooks[key] ??= { name: name || "Alan", notes: [] });
  if (name && key !== GENERAL) nb.name = name;
  const note = { id: newId(), text, sources: [], created: now, updated: now };
  nb.notes.push(note);
  return note;
}

/** Kaynağı ekler; aynı adres varsa dokunmaz ve false döner. */
export function addSource(note, { url, title }, now = Date.now()) {
  if (!isWebUrl(url) || note.sources.some(s => s.url === url)) return false;
  note.sources.push({ url, title: String(title || "").trim(), at: now });
  note.updated = now;
  return true;
}

export function findNote(data, id) {
  for (const [key, nb] of Object.entries(data.notebooks)) {
    const index = nb.notes.findIndex(n => n.id === id);
    if (index >= 0) return { key, index, note: nb.notes[index] };
  }
  return null;
}

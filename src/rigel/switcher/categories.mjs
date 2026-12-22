// Kısayol kılavuzunun saf mantığı: komut → kategori, tuş adları, süzme.

export const CATEGORIES = [
  { id: "sekmeler", label: "Sekmeler" },
  { id: "gezinme", label: "Gezinme" },
  { id: "paneller", label: "Paneller" },
  { id: "duzen", label: "Düzen ve görünüm" },
  { id: "alanlar", label: "Alanlar" },
  { id: "sayfa", label: "Sayfa" },
  { id: "diger", label: "Diğer" },
];

const EXACT = {
  sekmeler: ["newTab", "newPrivateTab", "reopenTab", "closeTab", "pinTab", "muteTab", "duplicateTab", "sleepTab", "sleepTabs",
    "closeOtherTabs", "closeTabsRight", "closeDuplicateTabs", "tabsPanel", "split"],
  gezinme: ["palette", "address", "home", "reload", "hardReload", "history", "bookmarks", "bookmark", "back", "forward"],
  paneller: ["downloads", "downloadsPanel"],
  duzen: ["fullscreen", "zoomReset", "zoomIn", "zoomOut"],
  sayfa: ["find", "translate", "copyUrl", "capturePage", "print", "viewSource", "savePage", "pip", "devtools"],
};
// En uzun önek kazanır.
const PREFIX = {
  "switcher.": "sekmeler", "tab.": "sekmeler", "tabs.": "sekmeler", "groups.": "sekmeler", "later.": "sekmeler", "zen.essential": "sekmeler",
  "webpanels.": "paneller", "notes.": "paneller", "library.": "gezinme", "sessions.": "sekmeler",
  "layout.": "duzen", "zen.compact": "duzen", "modes.": "duzen", "mode.": "duzen", "look.": "duzen", "theme.": "duzen",
  "bookmarks.": "duzen", "cinema.": "duzen", "mods.": "duzen",
  "zen.space": "alanlar", "spaces.": "alanlar",
  "zen.glance": "sayfa", "zen.split": "sekmeler", "zen.group": "sekmeler",
};
const exact = new Map(Object.entries(EXACT).flatMap(([cat, ids]) => ids.map(id => [id, cat])));
const prefixes = Object.keys(PREFIX).sort((a, b) => b.length - a.length);

export function categoryOf(id) {
  return exact.get(id) ?? PREFIX[prefixes.find(p => id.startsWith(p))] ?? "diger";
}

const NAMES = {
  Left: "←", Right: "→", Up: "↑", Down: "↓", PageUp: "PgUp", PageDown: "PgDn", Space: "Boşluk", Delete: "Del",
  Escape: "Esc", NumPlus: "Num +", NumMinus: "Num −",
};
/** "Ctrl+Shift+Left" → ["Ctrl", "Shift", "←"]; "Ctrl++" → ["Ctrl", "+"]. */
export function keyParts(combo) {
  const s = String(combo);
  const parts = s.endsWith("++") ? [...s.slice(0, -2).split("+"), "+"] : s.split("+");
  return parts.map(p => NAMES[p] ?? (p.length === 1 ? p.toLocaleUpperCase("tr") : p));
}

const KEYCODES = {
  VK_LEFT: "Left", VK_RIGHT: "Right", VK_UP: "Up", VK_DOWN: "Down", VK_HOME: "Home", VK_END: "End", VK_TAB: "Tab",
  VK_PAGE_UP: "PageUp", VK_PAGE_DOWN: "PageDown", VK_DELETE: "Delete", VK_RETURN: "Enter", VK_ESCAPE: "Escape", VK_BACK: "Backspace",
};
/** Firefox <key> öğesinin öznitelikleri → "Ctrl+Shift+T"; tuşu yoksa "". */
export function comboOfKey({ modifiers = "", key = "", keycode = "" } = {}) {
  const m = new Set(String(modifiers).toLowerCase().split(/[\s,]+/).filter(Boolean));
  const k = keycode ? KEYCODES[keycode] ?? keycode.replace(/^VK_/, "") : key === " " ? "Space" : key.toUpperCase();
  if (!k) return "";
  return [(m.has("accel") || m.has("control")) && "Ctrl", m.has("shift") && "Shift", m.has("alt") && "Alt", k].filter(Boolean).join("+");
}

export const fold = s => String(s ?? "").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");

/** Satır her sözcüğü (etiket, kategori ya da tuş) içeriyor mu? "ctrl+t" tuş birleşimi olarak aranır. */
export function matches(row, query) {
  const hay = fold(`${row.label} ${row.catLabel ?? ""} ${row.keys.join(" ")} ${row.keys.join(" ").replace(/\+/g, " ")}`);
  return fold(query).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

/** Satırları kategori sırasına dizer; boş kategori çıkmaz. */
export function groupRows(rows) {
  return CATEGORIES
    .map(c => ({ ...c, rows: rows.filter(r => r.cat === c.id) }))
    .filter(c => c.rows.length);
}

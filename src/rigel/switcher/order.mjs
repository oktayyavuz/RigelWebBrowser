// Sekme geçişinin saf mantığı: sıra, gezinme, kart ölçüleri ve sınırlı önbellek.

export const MODES = ["recent", "order", "off"];

/** Son kullanılana göre dizer: seçili sekme hep ilk, eşitlikte şerit sırası korunur. */
export function recentOrder(tabs, selected, lastUsed = t => t.lastAccessed) {
  const rank = new Map(tabs.map((t, i) => [t, i]));
  const at = t => Number(lastUsed(t)) || 0;
  return [...tabs].sort((a, b) => {
    if (a === selected || b === selected) return a === selected ? -1 : 1;
    return at(b) - at(a) || rank.get(a) - rank.get(b);
  });
}

/** Bir sonraki sıra numarası. Tuş basılı tutulurken (held) uçta durur, tek basışta başa sarar. */
export function step(index, delta, length, held = false) {
  if (length < 1) return 0;
  const next = index + delta;
  if (next >= 0 && next < length) return next;
  return held ? index : (next + length) % length;
}

/** `removed` sırasındaki öğe çıkınca vurgunun yeni yeri. */
export function afterRemove(index, removed, newLength) {
  const i = removed < index ? index - 1 : index;
  return Math.max(0, Math.min(i, newLength - 1));
}

const GAP = 10;
const PAD = 14;
const MIN = 148;
const MAX = 236;
const MOST = 8;

/** Kart genişliği ve aynı anda görünen kart sayısı. Fazlası varsa son kart yarım görünür (devamı olduğu anlaşılsın). */
export function stripMetrics(count, windowWidth) {
  const room = Math.min(windowWidth - 48, 1720) - 2 * PAD;
  const fit = Math.max(1, Math.floor((room + GAP) / (MIN + GAP)));
  const whole = Math.min(count, MOST, fit);
  const shown = count > whole && whole > 1 ? whole - 0.5 : whole;
  const card = Math.floor(Math.max(MIN, Math.min(MAX, (room - GAP * (Math.ceil(shown) - 1)) / shown)));
  const view = Math.min(room, Math.floor(card * shown + GAP * (Math.ceil(shown) - 1)));
  return { card, view, shown, gap: GAP, pad: PAD };
}

/** Küçük resim istenecek sıralar: vurgudan dışa doğru, yalnız görünen kartlar ve birer komşusu. */
export function thumbOrder(index, length, shown) {
  const reach = Math.ceil(shown) + 1;
  const out = [];
  for (let k = 0; k <= reach; k++) {
    for (const i of k ? [index + k, index - k] : [index]) if (i >= 0 && i < length) out.push(i);
  }
  return out;
}

/** En son kullanılan `max` kaydı tutar. */
export class Lru {
  #map = new Map();
  constructor(max) {
    this.max = max;
  }
  get size() {
    return this.#map.size;
  }
  get(key) {
    const v = this.#map.get(key);
    if (v !== undefined) {
      this.#map.delete(key);
      this.#map.set(key, v);
    }
    return v;
  }
  set(key, value) {
    this.#map.delete(key);
    this.#map.set(key, value);
    while (this.#map.size > this.max) this.#map.delete(this.#map.keys().next().value);
  }
  delete(key) {
    return this.#map.delete(key);
  }
  clear() {
    this.#map.clear();
  }
}

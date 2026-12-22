// Türkçe duyarsız bulanık eşleştirme ve puanlama (palet).

/** Karşılaştırma biçimi: küçük harf, işaretsiz (ş→s, ı/İ→i, ç→c…). */
export const fold = (s) =>
  String(s ?? "").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");

const WORD = /[\p{L}\p{N}]/u;
const wordStart = (text, i) => i === 0 || !WORD.test(text[i - 1]);

// Alt dizi: harfler sırayla geçer, ilki sözcük başındadır ve eşleşme fazla dağılmaz ("yskm" → "yeni sekme").
function subsequence(term, text) {
  if (term.length < 3) return 0;
  const reach = term.length * 3;
  let best = 0;
  for (let s = text.indexOf(term[0]); s >= 0; s = text.indexOf(term[0], s + 1)) {
    if (!wordStart(text, s)) continue;
    let at = s, joined = 0, heads = 1, ok = true;
    for (let k = 1; k < term.length; k++) {
      let next = text.indexOf(term[k], at + 1);
      if (next < 0) { ok = false; break; }
      // Bitişik değilse, yakında aynı harfle başlayan sözcük varsa onu yeğle.
      if (next !== at + 1) {
        for (let j = next; j >= 0 && j - s < reach; j = text.indexOf(term[k], j + 1)) {
          if (wordStart(text, j)) { next = j; break; }
        }
      }
      if (next === at + 1) joined++;
      if (wordStart(text, next)) heads++;
      at = next;
    }
    const span = at - s + 1;
    if (!ok || span > reach) continue;
    best = Math.max(best, (s ? 100 : 130) + Math.min(180, joined * 20 + heads * 25) - Math.min(80, (span - term.length) * 4));
  }
  return best;
}

function termScore(term, text) {
  const i = text.indexOf(term);
  if (i < 0) return subsequence(term, text);
  if (i === 0) return text.length === term.length ? 1000 : 900;
  for (let j = i; j >= 0; j = text.indexOf(term, j + 1)) if (wordStart(text, j)) return 700;
  return 500;
}

/**
 * Eşleşme puanı; 0 = eşleşmiyor. Sorgunun her sözcüğü başlıkta (bulanık) ya da ek metinde (düz) geçmelidir.
 * Sıra: tam > başlangıç > sözcük başı > içinde > yalnız ek metinde > alt dizi.
 */
export function score(query, title, extra = "") {
  const q = fold(query).trim();
  if (!q) return 1;
  const t = fold(title);
  if (t.includes(q)) return termScore(q, t);
  const x = extra ? fold(extra) : "";
  let sum = 0;
  const terms = q.split(/\s+/);
  for (const term of terms) {
    const s = Math.max(termScore(term, t), x.includes(term) ? 400 : 0);
    if (!s) return 0;
    sum += s;
  }
  return Math.min(650, sum / terms.length);
}

/** Puana göre sıralı eşleşmeler; eşit puanda özgün sıra korunur. `pick`: öğe → [başlık, ek metin]. */
export function rank(query, list, pick) {
  if (!fold(query).trim()) return [...list];
  return list
    .map((item) => ({ item, s: score(query, ...pick(item)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.item);
}

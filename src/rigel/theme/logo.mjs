// Rigel logosu: üst üste binen üç bantlı turuncu halka. Çizimin tek kaynağı burası;
// sayfalar buradan alır, scripts/logo.mjs ikon dosyalarını (svg, png, ico) buradan üretir.
// 32'lik tuval. Her bant 126° sürer ve ucu bir sonrakinin başını örter; döngü kapansın diye son bandın yarısı en üste yinelenir.

export const TURUNCU = [
  ["#d63a00", "#ff6a13", "#ffa94d"],
  ["#e04a00", "#ff7f1f", "#ffc067"],
  ["#c93200", "#fb5f0c", "#ff9838"],
];
const BUYUK = { r: 10.375, w: 8.5 };
const KUCUK = { r: 11.375, w: 8.875 }; // 32 px ve altı: göbek daha açık, tuval dolu
const BANT = 126, YARIM = 62;

const n = v => +v.toFixed(3);
const nokta = (r, a) => [n(16 + r * Math.cos((a * Math.PI) / 180)), n(16 + r * Math.sin((a * Math.PI) / 180))];
const bas = i => -150 + i * 120;
const yay = (r, a, b) => `M${nokta(r, a).join(" ")}A${r} ${r} 0 0 1 ${nokta(r, b).join(" ")}`;

/** <svg viewBox="0 0 32 32"> içine konacak işaretleme. id: sayfada benzersiz önek; stop: renk özniteliğini yazar. */
export function logoIci(id, { kucuk = false, renkler = TURUNCU, stop = c => `stop-color="${c}"` } = {}) {
  const { r, w } = kucuk ? KUCUK : BUYUK;
  const defs = renkler.map((renk, i) => {
    const [x1, y1] = nokta(r, bas(i) + 6), [x2, y2] = nokta(r, bas(i) + BANT);
    const duraklar = renk.map((c, j) => `<stop offset="${j / (renk.length - 1)}" ${stop(c)}/>`).join("");
    return `<linearGradient id="${id}${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${duraklar}</linearGradient>`;
  }).join("");
  const bant = (i, sinif, kay = 0) => `<path class="${sinif}" stroke="url(#${id}${i})" d="${yay(r, bas(i) + kay, bas(i) + BANT)}"/>`;
  return `<defs>${defs}</defs><g class="bantlar" fill="none" stroke-width="${w}" stroke-linecap="round">` +
    bant(2, "b3") + bant(1, "b2") + bant(0, "b1") + bant(2, "b3u", YARIM) + "</g>";
}

/** Tek renkli hali: bantların arası boşlukla ayrılır (context-fill glifi). */
export function logoTekRenk(renk = "context-fill") {
  const { r, w } = KUCUK, bosluk = 12;
  const yol = (i, kay, ek, c) => `<path stroke="${c}" d="${yay(r, bas(i) + kay, bas(i) + BANT + ek)}"/>`;
  const bant = (i, kay = 0) => yol(i, kay && kay + 24, bosluk, "#000") + yol(i, kay, 0, "#fff");
  return `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><g fill="none" stroke-width="${w}" stroke-linecap="round">` +
    bant(2) + bant(1) + bant(0) + bant(2, 80) + `</g></mask><path fill="${renk}" mask="url(#m)" d="M0 0h32v32H0z"/>`;
}

/** Sayfalar için hazır <svg> öğesi. */
export function logoOgesi(doc, size = 24, sinif = "") {
  const s = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 32 32");
  s.setAttribute("width", size);
  s.setAttribute("height", size);
  s.setAttribute("fill", "none");
  s.setAttribute("aria-hidden", "true");
  if (sinif) s.setAttribute("class", sinif);
  s.innerHTML = logoIci("lg" + Math.random().toString(36).slice(2, 7) + "-", { kucuk: size <= 32 });
  return s;
}

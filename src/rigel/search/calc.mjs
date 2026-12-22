// Palet hesap makinesi: küçük bir özyinelemeli ayrıştırıcı (kod çalıştırmaz).
// Desteklenen: + - * / ^ % (kalan), parantez, sqrt / karekök / √, pi, yüzde ("50 + %20", "%20 of 50", "240'ın %18'i").
// Belirsiz girdiler (24/7, 9-11, 4 x 4, pi) `weak` döner: palet bunları ilk satıra koymaz. Baştaki "=" hesabı zorlar.
import { fold } from "./fuzzy.mjs";

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const MAX_LEN = 160;

/**
 * "1,5" / "1.5" / "1.234,5" / "1,234.5" → { value, sep } (sep: ondalık ayırıcı, belli değilse null).
 * Tek nokta ve ardından tam üç basamak Türkçedeki binliktir ("1.500" = 1500, "0.125" değil); öbür tek ayırıcılar ondalıktır. Baştaki gereksiz sıfır (0532), IP ve tarih biçimleri sayı değildir → null.
 */
export function parseNumber(s) {
  let m;
  if (/^\d+$/.test(s)) return /^0\d/.test(s) ? null : { value: Number(s), sep: null };
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return { value: Number(s.replace(".", "")), sep: null };
  if ((m = /^(\d*)([.,])(\d+)$/.exec(s))) return /^0\d/.test(m[1]) ? null : { value: Number(`${m[1] || 0}.${m[3]}`), sep: m[2] };
  if (IPV4.test(s) || s[0] === "0") return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return { value: Number(s.replaceAll(".", "").replace(",", ".")), sep: "," };
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return { value: Number(s.replaceAll(",", "")), sep: "." };
  return null;
}

/**
 * Sonucu yazıya çevirir → { text, plain }. text: binlikleri dar boşlukla ayrılmış gösterim ("1 234,5"; nokta ondalıkla
 * karışmasın), plain: panoya giden biçim ("1234,5"). `frac`: en çok ondalık basamak.
 */
export function formatNumber(v, { sep = ",", frac = 10 } = {}) {
  if (v === 0) return { text: "0", plain: "0" };
  const abs = Math.abs(v);
  if (abs >= 1e15 || abs < 1e-6) {
    const [m, e] = Number(v.toPrecision(10)).toExponential().split("e");
    const mant = m.replace(".", sep), exp = e.replace("+", "");
    return { text: `${mant} × 10^${exp}`.replaceAll("-", "−"), plain: `${mant}e${exp}` };
  }
  const digits = Math.floor(Math.log10(abs)) + 1; // 1'den küçükse 0 ya da eksi
  const dec = digits > 0 ? Math.max(0, Math.min(14 - digits, frac)) : frac - digits;
  let s = Number.isInteger(v) ? String(v) : v.toFixed(dec);
  if (s.includes(".")) s = s.replace(/\.?0+$/, "");
  const [, neg, int, rest] = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  const tail = rest ? sep + rest : "";
  return { text: (neg && "−") + int.replace(/\B(?=(\d{3})+$)/g, "\u202f") + tail, plain: neg + int + tail };
}

const isOperand = (k) => !!k && (k.t === "num" || k.t === ")" || k.t === "pi" || k.t === "pct");

function tokenize(s) {
  const out = [];
  let i = 0;
  const eat = (re) => {
    re.lastIndex = i;
    const m = re.exec(s);
    if (m) i = re.lastIndex;
    return m;
  };
  const number = () => {
    const m = eat(/(?:\d|[.,]\d)[\d.,]*/y);
    return m && parseNumber(m[0]);
  };
  while (i < s.length) {
    if (eat(/\s+/y)) continue;
    const spaced = i > 0 && /\s/.test(s[i - 1]);
    const last = out.at(-1);
    const ch = s[i];
    if (/[\d.,]/.test(ch)) {
      const n = number();
      if (!n) return null;
      out.push({ t: "num", ...n });
      // "240'ın %18'i": tamlayan eki
      if (eat(/(?:['’]|\s+)n?[ıiuü]n(?=\s*%)/iuy)) out.push({ t: "gen" });
      continue;
    }
    if (ch === "%") {
      i++;
      if (!isOperand(last)) {
        eat(/\s+/y);
        const n = number();
        if (!n) return null;
        out.push({ t: "pct", ...n });
        eat(/(?:['’]|\s+)?s?[ıiuü](?![\p{L}\p{N}])/iuy);
      } else if (/^\s*(?:[\d.,(√π]|pi|sqrt|karek)/iu.test(s.slice(i))) {
        if (spaced !== /\s/.test(s[i])) return null; // "50 %20": kalan mı yüzde mi belli değil
        out.push({ t: "mod" });
      } else if (last.t === "num") last.t = "pct";
      else return null;
      continue;
    }
    if ("+-*/^()".includes(ch)) { i++; out.push({ t: ch }); continue; }
    if (ch === "√") { i++; out.push({ t: "sqrt" }); continue; }
    const w = eat(/\p{L}+/uy);
    if (!w) return null;
    const word = fold(w[0]);
    if (word === "x" && spaced && /\s/.test(s[i] ?? "")) out.push({ t: "*", x: true });
    else if (word === "pi" || word === "π") out.push({ t: "pi" });
    else if (word === "sqrt" || word === "karekok") out.push({ t: "sqrt" });
    else if (word === "of" && last?.t === "pct") out.push({ t: "of" });
    else return null;
  }
  return out;
}

const FAIL = Symbol("hesap değil");

// Ara değer: { v, pct }. pct: tek başına yüzde; toplama ve çıkarmada soldaki değere uygulanır.
function evaluate(toks) {
  let i = 0, ops = 0, juxtaposed = false;
  const peek = () => toks[i]?.t;
  const fail = () => { throw FAIL; };

  function expr() {
    let l = term();
    while (peek() === "+" || peek() === "-") {
      const sign = toks[i++].t === "+" ? 1 : -1;
      if (l.pct) fail();
      const r = term();
      ops++;
      l = { v: l.v + sign * (r.pct ? l.v * r.v : r.v) };
    }
    return l;
  }
  function term() {
    let l = unary();
    for (;;) {
      const t = peek();
      if (t === "*" || t === "/" || t === "mod") {
        i++;
        const r = unary();
        l = { v: t === "*" ? l.v * r.v : t === "/" ? l.v / r.v : l.v % r.v };
      } else if (t === "(" || t === "pi" || t === "sqrt") { // 2pi, 2(3+4)
        if (t === "(") juxtaposed = true;
        l = { v: l.v * unary().v };
      } else return l;
      ops++;
    }
  }
  function unary() {
    if (peek() === "-") { i++; const r = unary(); return { ...r, v: -r.v }; }
    if (peek() === "+") { i++; return unary(); }
    const b = postfix();
    if (peek() !== "^") return b;
    i++;
    ops++;
    return { v: b.v ** unary().v };
  }
  function postfix() {
    const b = primary();
    if (b.pct && peek() === "of") { i++; ops++; return { v: b.v * unary().v }; }
    if (peek() !== "gen") return b;
    i++;
    if (peek() !== "pct") fail();
    ops++;
    return { v: b.v * primary().v };
  }
  function primary() {
    const k = toks[i++];
    switch (k?.t) {
      case "num": return { v: k.value };
      case "pct": return { v: k.value / 100, pct: true };
      case "pi": return { v: Math.PI };
      case "sqrt": ops++; return { v: Math.sqrt(postfix().v) };
      case "(": {
        const r = expr();
        if (toks[i++]?.t !== ")") fail();
        return r;
      }
      default: return fail();
    }
  }

  const r = expr();
  if (i !== toks.length || r.pct || !Number.isFinite(r.v)) return null;
  return { value: r.v, ops, juxtaposed };
}

// Tarih, telefon, yıl aralığı: işlem işareti içerse de hesap değildir.
const NOT_MATH = [
  /^\d{1,4}([/-])\d{1,2}\1\d{1,4}$/,
  /^\d{1,2}\s*([/-])\s*\d{1,2}\s*\1\s*(?:19|20)\d\d$/,
  /^\d+(?:-\d+){2,}$/,
  /^(?:1[0-2]|[1-9])\/(?:19|20)\d\d$/,
  /^(?:19|20)\d\d[/-](?:(?:19|20)\d\d|0\d|1[0-2])$/,
];

const SIGNS = { "*": " × ", "/": " ÷ ", "+": " + ", "-": " − ", mod: " mod ", of: " × ", gen: " × ", sqrt: "√", pi: "π" };
function describe(toks, sep) {
  return toks.map((k, i) => {
    if (k.t === "num") return formatNumber(k.value, { sep }).text;
    if (k.t === "pct") return "%" + formatNumber(k.value, { sep }).text;
    if ((k.t === "-" || k.t === "+") && !isOperand(toks[i - 1])) return k.t === "-" ? "−" : "";
    return SIGNS[k.t] ?? k.t;
  }).join("").trim();
}

/** Matematik ifadesiyse { value, text, plain, expr, weak }, değilse null. expr: girdinin nasıl okunduğu. */
export function calculate(input) {
  let s = String(input ?? "").trim();
  if (!s || s.length > MAX_LEN) return null;
  const forced = s[0] === "=";
  s = s.replace(/^=\s*/, "").replace(/\s*=$/, "")
    .replace(/[×·∙]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/\*\*/g, "^").replace(/yüzde\s*/giu, "%");
  if (!forced && NOT_MATH.some((re) => re.test(s))) return null;
  const toks = tokenize(s);
  if (!toks?.length) return null;
  let r;
  try {
    r = evaluate(toks);
  } catch (e) {
    if (e === FAIL) return null;
    throw e;
  }
  const lonePi = toks.length === 1 && toks[0].t === "pi";
  if (!r || (!r.ops && !lonePi)) return null;
  const times = toks.filter((k) => k.t === "*");
  const weak = !forced && (lonePi || r.juxtaposed || /^[\d.,]+[/-][\d.,]+$/.test(s) || (times.length > 0 && times.every((k) => k.x)));
  const sep = toks.find((k) => k.sep)?.sep ?? ",";
  return { value: r.value, ...formatNumber(r.value, { sep }), expr: describe(toks, sep), weak };
}

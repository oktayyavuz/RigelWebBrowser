// Çevrimdışı birim dönüştürme (palet): "5 km mil", "10 inç kaç cm", "72 f c", "100 km/h mph".
import { fold } from "./fuzzy.mjs";
import { formatNumber, parseNumber } from "./calc.mjs";

// Tür → [etiket, temel birime çarpan, "yazılışlar" (işaretsiz küçük harf, | ile ayrılır)].
const TABLE = {
  uzunluk: [
    ["mm", 1e-3, "mm|milimetre|millimeter"], ["cm", 1e-2, "cm|santim|santimetre|centimeter|centimeters"], ["dm", 0.1, "dm|desimetre"],
    ["m", 1, "m|mt|metre|meter|meters"], ["km", 1e3, "km|kilometre|kilometer|kilometers"],
    ["inç", 0.0254, 'in|inc|inch|inches|"'], ["ft", 0.3048, "ft|fit|feet|foot|ayak"], ["yd", 0.9144, "yd|yard|yards|yarda"],
    ["mil", 1609.344, "mi|mil|mile|miles"], ["deniz mili", 1852, "nmi|deniz mili|nautical mile|nautical miles"],
  ],
  kütle: [
    ["mg", 1e-6, "mg|miligram|milligram"], ["g", 1e-3, "g|gr|gram|grams"], ["kg", 1, "kg|kilo|kilogram|kilograms"], ["ton", 1e3, "t|ton|tonne"],
    ["lb", 0.45359237, "lb|lbs|libre|pound|pounds"], ["oz", 0.028349523125, "oz|ons|ounce|ounces"], ["stone", 6.35029318, "st|stone"],
  ],
  sıcaklık: [["°C", 0, "c|celsius|santigrat"], ["°F", 0, "f|fahrenhayt|fahrenheit"], ["K", 0, "k|kelvin"]],
  veri: [
    ["bit", 1 / 8, "bit|bits"], ["bayt", 1, "b|bayt|byte|bytes"],
    ["KB", 1e3, "kb|kilobayt|kilobyte"], ["MB", 1e6, "mb|megabayt|megabyte"], ["GB", 1e9, "gb|gigabayt|gigabyte"],
    ["TB", 1e12, "tb|terabayt|terabyte"], ["PB", 1e15, "pb|petabayt|petabyte"],
    ["KiB", 2 ** 10, "kib"], ["MiB", 2 ** 20, "mib"], ["GiB", 2 ** 30, "gib"], ["TiB", 2 ** 40, "tib"],
    ["Mbit", 1e6 / 8, "mbit|megabit"], ["Gbit", 1e9 / 8, "gbit|gigabit"],
  ],
  "veri hızı": [
    ["Kbps", 1e3 / 8, "kbps|kbit/s"], ["Mbps", 1e6 / 8, "mbps|mbit/s"], ["Gbps", 1e9 / 8, "gbps|gbit/s"],
    ["KB/sn", 1e3, "kb/s|kb/sn"], ["MB/sn", 1e6, "mb/s|mb/sn"], ["GB/sn", 1e9, "gb/s|gb/sn"],
  ],
  süre: [
    ["ms", 1e-3, "ms|milisaniye|millisecond|milliseconds"], ["sn", 1, "s|sn|saniye|sec|second|seconds"],
    ["dk", 60, "dk|dakika|min|minute|minutes"], ["saat", 3600, "h|sa|saat|hr|hour|hours"], ["gün", 86400, "gun|day|days"],
    ["hafta", 604800, "hafta|week|weeks"], ["yıl", 31536000, "yil|year|years"],
  ],
  // "km/s" Türkçede çoğunlukla saatte kilometredir.
  hız: [
    ["km/sa", 1 / 3.6, "km/h|km/sa|km/saat|km/s|kmh|kph"], ["mph", 0.44704, "mph|mil/saat|mil/sa|mi/h"],
    ["m/sn", 1, "m/s|m/sn|metre/saniye"], ["knot", 1852 / 3600, "kn|kt|knot|knots"],
  ],
  alan: [
    ["cm²", 1e-4, "cm2|santimetrekare"], ["m²", 1, "m2|metrekare|sqm"], ["km²", 1e6, "km2|kilometrekare"], ["dönüm", 1e3, "donum|dekar"],
    ["hektar", 1e4, "ha|hektar|hectare|hectares"], ["akre", 4046.8564224, "ac|akre|acre|acres"], ["ft²", 0.09290304, "ft2|sqft|fitkare"],
  ],
  hacim: [
    ["ml", 1e-3, "ml|mililitre|milliliter"], ["cl", 1e-2, "cl|santilitre"], ["L", 1, "l|lt|litre|liter|liters"], ["m³", 1e3, "m3|metrekup"],
    ["galon (ABD)", 3.785411784, "gal|galon|gallon|gallons"], ["fl oz (ABD)", 0.0295735295625, "fl oz|floz"],
  ],
  basınç: [["bar", 1e5, "bar"], ["psi", 6894.757293168, "psi"], ["atm", 101325, "atm|atmosfer"], ["kPa", 1e3, "kpa"]],
  enerji: [["J", 1, "j|jul|joule"], ["kJ", 1e3, "kj"], ["kcal", 4184, "kcal|kalori"], ["kWh", 3.6e6, "kwh"]],
  güç: [["W", 1, "w|watt"], ["kW", 1e3, "kw|kilowatt"], ["bg", 735.49875, "bg|ps|beygir"], ["hp", 745.69987158, "hp|horsepower"]],
};

const UNITS = new Map();
for (const [kind, rows] of Object.entries(TABLE)) {
  for (const [label, factor, names] of rows) for (const n of names.split("|")) UNITS.set(n, { kind, label, factor });
}

const toC = { "°C": (v) => v, "°F": (v) => ((v - 32) * 5) / 9, K: (v) => v - 273.15 };
const fromC = { "°C": (v) => v, "°F": (v) => (v * 9) / 5 + 32, K: (v) => v + 273.15 };
const convert = (v, a, b) => (a.kind === "sıcaklık" ? fromC[b.label](toC[a.label](v)) : (v * a.factor) / b.factor);

// "km'yi", "mil'e": kesmeyle ayrılmış ek atılır.
const clean = (s) => s.replace(/['’]\p{L}+/gu, "").replace(/[°º]/g, "").replace(/²|\^2/g, "2").replace(/³|\^3/g, "3").trim();
const LINK = /^(?:(?:kac|to|in|=|->|→)\s*)(?=\S)/;
const find = (s) => UNITS.get(s) ?? UNITS.get(s.replace(/\s*\/\s*/g, "/"));

const digitsOf = (v) => Math.max(2, 6 - Math.max(0, Math.floor(Math.log10(Math.abs(v) || 1))));

/** Dönüştürme ifadesiyse { value, text, plain, expr, note }, değilse null. */
export function convertUnits(input) {
  const raw = String(input ?? "").trim();
  if (raw.length > 80) return null;
  const m = /^([-−]?)((?:\d|[.,]\d)[\d.,]*)\s*(\D.*)$/u.exec(raw);
  const n = m && parseNumber(m[2]);
  if (!n) return null;
  const v = m[1] ? -n.value : n.value;
  const words = clean(fold(m[3])).replace(/\s*(?:eder|yapar|cevir|=|\?)+$/g, "").split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const a = find(words.slice(0, i).join(" "));
    if (!a) continue;
    const rest = words.slice(i).join(" ");
    const b = find(rest) ?? find(rest.replace(LINK, ""));
    if (!b || a.kind !== b.kind || a.label === b.label) continue;
    if (v < 0 && a.kind !== "sıcaklık") return null;
    const value = convert(v, a, b);
    if (a.kind === "sıcaklık" && convert(v, a, UNITS.get("k")) < 0) return null;
    const sep = n.sep ?? ",";
    const f = formatNumber(value, { sep, frac: digitsOf(value) });
    // Veri birimleri onlu (1 GB = 1000 MB); ikili karşılığı ayrıca not edilir.
    const bin = a.kind === "veri" && UNITS.get(a.label.toLowerCase().replace("b", "ib")), binTo = bin && UNITS.get(b.label.toLowerCase().replace("b", "ib"));
    const note = bin && binTo ? `1024 tabanında ${formatNumber(convert(v, bin, binTo), { sep, frac: 4 }).text}` : "";
    return { value, text: `${f.text} ${b.label}`, plain: f.plain, expr: `${formatNumber(v, { sep }).text} ${a.label}`, note };
  }
  return null;
}

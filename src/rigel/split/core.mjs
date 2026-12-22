// Bölünmüş görünümün saf mantığı: oran, genişlik ve kayıtlı ikililer.

export const RATIOS = [33, 50, 67];
export const MIN_SIDE = 280;

/** Soldaki sayfanın piksel genişliği; iki yan da en az MIN_SIDE kalır (pencere çok darsa ortadan bölünür). */
export function leftWidth(ratio, total) {
  if (!(total > 0)) return 0;
  if (total < MIN_SIDE * 2) return Math.round(total / 2);
  return Math.round(Math.min(total - MIN_SIDE, Math.max(MIN_SIDE, (total * ratio) / 100)));
}

const okUrl = u => {
  try {
    return /^https?:$/.test(new URL(u).protocol);
  } catch {
    return false;
  }
};

export function cleanPairs(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(p => p && typeof p.id === "string" && Array.isArray(p.urls) && p.urls.length === 2 && p.urls.every(okUrl))
    .map(p => ({
      id: p.id, name: String(p.name ?? "").trim().slice(0, 60) || "Adsız ikili", urls: [...p.urls],
      ratio: Number.isFinite(p.ratio) ? Math.min(85, Math.max(15, Math.round(p.ratio))) : 50,
    }))
    .slice(0, 40);
}

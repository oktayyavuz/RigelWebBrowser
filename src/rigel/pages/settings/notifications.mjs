// Ayarlar › Gizlilik › Bildirimler. Bildirim gizliliği notifications.sys.mjs tarafından uygulanır;
// burada genel anahtarlar, site başına değerler ve izin listesi yönetilir.
import { h, icon, getPref, setPref, getJSON, setJSON, watch, toggle, select, row, card } from "./ui.mjs";

const PERM = "desktop-notification";
const SITES = "rigel.notifications.sites";
const ALLOW = Services.perms.ALLOW_ACTION;
const DENY = Services.perms.DENY_ACTION;

const hostOf = p => { try { return /^https?$/.test(p.principal.scheme) ? p.principal.host : ""; } catch { return ""; } };

/** Köken -> { hide?, tabOnly? } yazar; boş kalan girdi silinir. */
function setSite(origin, key, value) {
  const all = getJSON(SITES, {});
  const own = { ...(all[origin] ?? {}) };
  if (value === "") delete own[key];
  else own[key] = value === "1";
  if (Object.keys(own).length) all[origin] = own;
  else delete all[origin];
  setJSON(SITES, all);
}

const triSelect = (origin, key, labels) => {
  const sel = select([["", labels[0]], ["1", labels[1]], ["0", labels[2]]], {
    get: () => { const v = getJSON(SITES, {})[origin]?.[key]; return typeof v === "boolean" ? (v ? "1" : "0") : ""; },
    set: v => setSite(origin, key, v),
    names: [SITES],
  });
  sel.classList.add("tsel");
  return sel;
};

function siteList() {
  const box = h("div", { class: "perms nsites" });
  const paint = () => {
    let all = [];
    try { all = Services.perms.getAllByTypes([PERM]); } catch {}
    const items = all.filter(p => hostOf(p) && (p.capability === ALLOW || p.capability === DENY));
    items.sort((a, b) => hostOf(a).localeCompare(hostOf(b)));
    box.replaceChildren(...(items.length ? items.map(p => {
      const origin = p.principal.originNoSuffix;
      const state = select([[String(ALLOW), "İzin verildi"], [String(DENY), "Engellendi"]], {
        get: () => p.capability,
        set: v => Services.perms.addFromPrincipal(p.principal, PERM, +v),
        names: [],
      });
      state.classList.add("tsel");
      const remove = h("button", { type: "button", class: "iconbtn", title: "İzni kaldır", "aria-label": `${hostOf(p)} bildirim iznini kaldır`,
        onclick: () => {
          Services.perms.removeFromPrincipal(p.principal, PERM);
          const all2 = getJSON(SITES, {});
          if (all2[origin]) { delete all2[origin]; setJSON(SITES, all2); }
        } }, icon("close", 14));
      return h("div", { class: "perm nsite" },
        h("span", { class: "host", text: hostOf(p) }),
        h("label", { class: "nlbl" }, h("small", { text: "İçerik" }), triSelect(origin, "hide", ["Genel ayar", "Gizle", "Göster"])),
        h("label", { class: "nlbl" }, h("small", { text: "Bildirim" }), triSelect(origin, "tabOnly", ["Genel ayar", "Yalnız sekme açıkken", "Her zaman"])),
        state, remove);
    }) : [h("p", { class: "hint", text: "Henüz bildirim izni verilmiş ya da engellenmiş site yok." })]));
  };
  paint();
  watch("topic:perm-changed", paint);
  return box;
}

export function bildirimler() {
  return card("Bildirimler",
    row({ id: "notifHide", label: "Bildirim içeriğini gizle",
      desc: "Masaüstü bildiriminde yalnız \"Site: Yeni bildirim\" görünür; mesaj metni ve gönderenin resmi gösterilmez. Aşağıdan site başına değiştirilebilir.",
      keywords: "bildirim içerik gizle mesaj gizlilik notification privacy hide instagram whatsapp", control: toggle("rigel.notifications.hideContent") }),
    row({ id: "notifTab", label: "Yalnız sitenin sekmesi açıkken bildir",
      desc: "Sitenin açık bir sekmesi (gizli olmayan bir pencerede) yoksa bildirim gösterilmez. Site kapalıyken gelen push bildirimleri bastırılır.",
      keywords: "bildirim sekme kapalı açıkken push arka plan notification tab closed", control: toggle("rigel.notifications.onlyWithTab") }),
    row({ id: "notifMerge", label: "Çift bildirimleri birleştir", desc: "Bazı siteler aynı olay için iki bildirim yollar (ör. Instagram: mesaj + \"Görmediğin bildirimlerin var\"). 5 saniye içinde aynı siteden gelen ikincisi gösterilmez.",
      keywords: "bildirim çift iki tekrar birleştir yinelenen duplicate instagram", control: toggle("rigel.notifications.merge", { get: () => getPref("rigel.notifications.merge", true) }) }),
    row({ id: "notifBlock", label: "Yeni bildirim isteklerini engelle",
      desc: "Siteler bildirim izni isteyemez. Daha önce verilen izinler aşağıda durur.",
      keywords: "bildirim iste sor engelle notification request block default", control: toggle("permissions.default.desktop-notification", {
        get: () => getPref("permissions.default.desktop-notification", 0) === 2,
        set: v => setPref("permissions.default.desktop-notification", v ? 2 : 0),
      }) }),
    row({ id: "notifSites", label: "Bildirim izinli siteler",
      desc: "İzni değiştir ya da kaldır; içerik gizleme ve sekme kuralını yalnız o site için ayarla.",
      keywords: "bildirim izin site liste kaldır notification permission sites", control: siteList(), stack: true }));
}

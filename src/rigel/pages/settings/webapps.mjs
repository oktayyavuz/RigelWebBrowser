// Ayarlar › Web uygulamaları: "Uygulama olarak kur" ile kurulan siteler (webapps/api.mjs).
import { h, icon, row, card, notify, watch, chromeWin } from "./ui.mjs";
import { list, remove, open, platformNote } from "chrome://userscripts/content/webapps/api.mjs";

const btn = (text, onclick, cls = "soft", ic) => h("button", { type: "button", class: "btn " + cls, onclick }, ic && icon(ic, 14), text);

export function uygulamalar() {
  const box = h("div", { class: "perms apps" });
  const paint = async () => {
    const apps = await list();
    box.replaceChildren(...(apps.length ? apps.map(a => h("div", { class: "perm app" },
      h("span", { class: "host" }, h("b", { text: a.name }), " ", h("small", { text: a.host })),
      btn("Aç", async () => {
        try { await open(a.id); } catch (e) { notify("Uygulama açılamadı: " + e.message, false); }
      }, "soft", "external"),
      h("button", { type: "button", class: "iconbtn", title: "Uygulamayı kaldır", "aria-label": `${a.name} uygulamasını kaldır`,
        onclick: async () => {
          if (!Services.prompt.confirm(chromeWin(), "Uygulamayı kaldır", `"${a.name}" uygulaması ve masaüstü girdisi silinir. Site verilerin korunur.`)) return;
          try { await remove(a.id); notify("Uygulama kaldırıldı"); } catch (e) { notify("Kaldırılamadı: " + e.message, false); }
          setTimeout(paint, 300);
        } }, icon("trash", 14)))) : [h("p", { class: "hint", text: "Henüz uygulama kurulmadı. Bir siteyi açıp komut paletinden (Ctrl K) \"Uygulama olarak kur\" de." })]));
  };
  paint();
  // Kayıt dosyası yazımı gecikmeli olabilir; pencere odağa gelince yenile.
  const onFocus = () => paint();
  addEventListener("focus", onFocus);
  watch("topic:rigel-webapps-changed", paint);
  return [
    card(null,
      row({ id: "appInstall", label: "Bu siteyi uygulama olarak kur", desc: `Açık siteyi ayrı, sade bir pencerede açar; masaüstüne simgesiyle girdi ekler. ${platformNote()}`,
        keywords: "uygulama kur pwa web uygulaması site pencere masaüstü simge taskbar",
        control: btn("Uygulama olarak kur", () => chromeWin()?.Rigel?.webapps?.install?.(), "", "plus") }),
      row({ id: "appNote", label: "Nasıl çalışır", desc: "Uygulama penceresinde sekme şeridi yok; yalnız geri, ileri, yenile ve menü. Siteden başka bir adrese giden bağlantılar normal Rigel penceresinde açılır. Çerezler ve oturumlar Rigel'le ortaktır.",
        keywords: "uygulama pencere bağlantı çerez oturum" })),
    card("Kurulu uygulamalar", box),
  ];
}

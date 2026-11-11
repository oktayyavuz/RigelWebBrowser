// Parola içe aktarma (Ayarlar › İçe aktar ve kurulum sihirbazı ortak).
// Rigel başka tarayıcıların parolalarını kendisi çözmez: eski tarayıcıda parolalar CSV'ye dışa aktarılır,
// Firefox'un kendi CSV içe aktarıcısı (LoginCSVImport) dosyayı okur. CSV düz metin parola içerdiğinden
// aktarım sonrası dosyanın silinmesi önerilir (onayla).
import { h, icon, chromeWin } from "./ui.mjs";

export const PASSWORD_HELP = "Parolalar aktarılamadıysa: eski tarayıcında parolaları CSV olarak dışa aktar, sonra buradan içe aktar. "
  + "Chromium tabanlı tarayıcılarda Ayarlar › Parolalar › Dışa aktar; Firefox'ta Parolalar › Dışa aktar. İşin bitince CSV dosyasını sil: parolalar düz metin olarak durur.";

/** Dosya seçtirip CSV'den içe aktarır. İptal edilirse null, aksi halde { added, modified, same, error, path }. */
export async function importPasswordsCSV() {
  const win = chromeWin();
  const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
  fp.init(window.browsingContext, "Parola dosyasını seç (CSV)", Ci.nsIFilePicker.modeOpen);
  fp.appendFilter("CSV / TSV", "*.csv; *.tsv");
  fp.appendFilters(Ci.nsIFilePicker.filterAll);
  const rv = await new Promise(res => fp.open(res));
  if (rv !== Ci.nsIFilePicker.returnOK || !fp.file) return null;
  const { LoginCSVImport } = ChromeUtils.importESModule("resource://gre/modules/LoginCSVImport.sys.mjs");
  const summary = await LoginCSVImport.importFromCSV(fp.file.path);
  const out = { added: 0, modified: 0, same: 0, error: 0, path: fp.file.path };
  for (const item of summary) {
    if (item.result === "added") out.added++;
    else if (item.result === "modified") out.modified++;
    else if (item.result === "no_change") out.same++;
    else out.error++;
  }
  // Düz metin parola dosyası: kullanıcı onaylarsa silinir.
  try {
    const del = Services.prompt.confirmEx(
      win, "Parolalar aktarıldı",
      `${out.added} yeni, ${out.modified} güncellenen parola.\n\nCSV dosyası parolaları düz metin olarak içerir. Şimdi silinsin mi?\n${out.path}`,
      Services.prompt.BUTTON_POS_0 * Services.prompt.BUTTON_TITLE_IS_STRING + Services.prompt.BUTTON_POS_1 * Services.prompt.BUTTON_TITLE_IS_STRING,
      "Dosyayı sil", "Kalsın", null, null, {});
    if (del === 0) {
      await IOUtils.remove(out.path);
      out.deleted = true;
    }
  } catch (e) {
    console.error("[rigel] CSV silinemedi", e);
  }
  return out;
}

export function openPasswordManager() {
  chromeWin()?.openTrustedLinkIn("about:logins", "tab");
}

/** Yönlendirme notu + iki düğme (CSV'yi içe aktar, parola yöneticisini aç) + sonuç satırı. */
export function passwordImportBlock() {
  const status = h("p", { class: "pw-status", role: "status", hidden: true });
  const run = async () => {
    status.hidden = false;
    status.className = "pw-status";
    status.textContent = "Aktarılıyor…";
    try {
      const r = await importPasswordsCSV();
      if (!r) { status.hidden = true; return; }
      status.textContent = `${r.added} yeni parola eklendi, ${r.modified} güncellendi`
        + (r.same ? `, ${r.same} zaten vardı` : "") + (r.error ? `, ${r.error} satır okunamadı` : "")
        + (r.deleted ? ". CSV dosyası silindi." : ". CSV dosyasını silmeyi unutma.");
    } catch (e) {
      status.className = "pw-status bad";
      status.textContent = "Parolalar aktarılamadı: dosya geçerli bir parola CSV'si değil.";
      console.error("[rigel] parola içe aktarma", e);
    }
  };
  return h("div", { class: "pw-import" },
    h("p", { class: "pw-help", text: PASSWORD_HELP }),
    h("div", { class: "pw-actions" },
      h("button", { type: "button", class: "btn soft", onclick: run }, icon("import", 16), "CSV'den parolaları içe aktar…"),
      h("button", { type: "button", class: "btn soft", onclick: openPasswordManager }, icon("external", 16), "Parola yöneticisini aç")),
    status);
}

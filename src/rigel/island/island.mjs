// Akıllı ada: adaya bağlanan parçalar (shell/ada.mjs kurar).
//   - site simgesi ve site paneli        (site.mjs)
//   - şimdi çalıyor ve medya merkezi     (media.mjs)
//   - yükleme çizgisi ve indirme halkası (progress.mjs, downloads.mjs)
//   - üstüne gelince hızlı eylemler      (actions.mjs)
// Ada düzeninden çıkılınca her şey geri alınır.

import { isPrivate } from "../shell/common.mjs";
import { createSite } from "./site.mjs";
import { createMedia } from "./media.mjs";
import { createDownloads } from "./downloads.mjs";
import { createProgress } from "./progress.mjs";
import { createActions } from "./actions.mjs";

const SHEET = "chrome://userscripts/content/island/island.css";

export function initIsland(win, d, { island, identity }) {
  const utils = win.windowUtils;
  utils.loadSheetUsingURIString(SHEET, utils.AUTHOR_SHEET);
  d.add(() => {
    try { utils.removeSheetUsingURIString(SHEET, utils.AUTHOR_SHEET); } catch {}
  });

  let actions = null;
  const site = createSite(win, d, { island, beforeOpen: () => actions?.hide() });
  const media = createMedia(win, d, { island });
  const downloads = createDownloads(win, d, { priv: isPrivate(win) });
  const progress = createProgress(win, d, { island });
  actions = createActions(win, d, {
    island,
    triggers: [identity, site.node],
    blocked: () => site.isOpen() || !!win.document.getElementById("rigel-palette")?.hasAttribute("open")
      || win.document.documentElement.hasAttribute("data-rigel-focus"),
    isMedia: tab => media.isMediaTab(tab),
  });

  island.insertBefore(site.node, identity);
  island.append(media.segment, downloads.node);
  d.add(() => { site.node.remove(); media.segment.remove(); downloads.node.remove(); });

  // Dışarıdan erişim (komutlar, sınamalar).
  const Rigel = (win.Rigel ??= {});
  Rigel.island = { site, media, downloads, progress, actions };
  d.add(() => { delete Rigel.island; });

  // Palet komutları (kayıt defteri hangi sırada gelirse gelsin).
  const unreg = [];
  const register = () => {
    const reg = win.Rigel?.commands?.register;
    if (!reg || unreg.length) return;
    const add = spec => unreg.push(reg(spec));
    try {
      add({ id: "island.media", label: "Medya merkezi", sub: "çalan ve duraklatılmış sekmeler", icon: "volume", run: () => media.openMenu() });
      add({ id: "island.media.toggle", label: "Medyayı oynat / duraklat", sub: "çalan sekmede", icon: "volume", when: () => media.count() > 0, run: () => media.toggleCurrent() });
      add({ id: "island.media.next", label: "Sonraki parça", sub: "çalan medyada", icon: "arrow", when: () => media.list().some(m => m.next), run: () => media.nextCurrent() });
      add({ id: "island.site", label: "Site paneli", sub: "izinler, yakınlaştırma, site verisi", icon: "globe", run: () => site.open() });
    } catch (e) {
      win.dump(`[rigel] ada komutları kaydedilemedi: ${e}\n`);
    }
  };
  d.on(win, "rigel:components-ready", register);
  register();
  d.add(() => { for (const u of unreg.splice(0)) { try { u?.(); } catch {} } });

  return {
    /** Ada yeniden çizilirken: sekme durumuna bağlı parçalar. */
    update(sel) {
      site.update();
      progress.sync(sel);
      media.refresh();
    },
  };
}

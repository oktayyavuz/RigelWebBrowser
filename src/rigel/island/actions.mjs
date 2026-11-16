// Adanın üstüne gelince (yaklaşık 300 ms sonra) altında beliren hızlı eylem satırı:
// adresi kopyala, okuma modu, çevir, resim içinde resim, ekran görüntüsü.
// Sayfaya uymayan düğmeler gösterilmez; satır, sayfa araştırması (video, dil) bitince çizilir.

import { doCmd, tabUri } from "../shell/common.mjs";
import { el, icon, say } from "./util.mjs";

const DELAY = 300;
const GRACE = 140;

const isWeb = tab => /^(https?|file):/.test(tabUri(tab)?.spec ?? "");

export function createActions(win, d, { island, triggers, blocked, isMedia }) {
  const doc = win.document;
  const { gBrowser } = win;
  let node = null;
  let showT = 0;
  let hideT = 0;
  let token = 0;

  // --- Uygulanabilirlik ---------------------------------------------------------------------
  const readerState = browser => {
    const spec = browser.currentURI?.spec ?? "";
    if (spec.startsWith("about:reader")) return "active";
    return browser.isArticle ? "ready" : "";
  };

  const translationsActor = browser => {
    try {
      const TP = win.TranslationsParent
        ?? ChromeUtils.importESModule("resource://gre/actors/TranslationsParent.sys.mjs").TranslationsParent;
      return TP.getTranslationsActor(browser);
    } catch {
      return null;
    }
  };
  const targetLang = () => Services.prefs.getStringPref("rigel.translate.to", "tr");
  const translateState = browser => {
    if (!Services.prefs.getBoolPref("browser.translations.enable", true)) return "";
    const a = translationsActor(browser);
    if (!a) return "";
    try {
      if (a.languageState?.requestedLanguagePair) return "active";
      const lang = a.languageState?.detectedLanguages?.docLangTag;
      return lang && lang !== targetLang() && !lang.startsWith(targetLang()) ? "ready" : "";
    } catch {
      return "";
    }
  };

  /** Sayfada (aynı kökenli çerçeveler dahil) <video> var mı: içerik işlem betiğiyle sorulur. null: bilinmiyor. */
  function probeVideo(browser) {
    return new Promise(resolve => {
      const mm = browser.messageManager;
      if (!mm?.loadFrameScript) return resolve(null);
      const reply = `rigel:video:${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
      let t = 0;
      const done = v => {
        try { mm.removeMessageListener(reply, onMsg); } catch {}
        win.clearTimeout(t);
        resolve(v);
      };
      const onMsg = m => done(!!m.data);
      t = win.setTimeout(() => done(null), 220);
      try {
        mm.addMessageListener(reply, onMsg);
        const code = `(function(){let f=false;const walk=w=>{try{if(f)return;if(w.document.querySelector('video'))f=true;for(let i=0;i<w.frames.length&&!f;i++)walk(w.frames[i]);}catch(e){}};try{walk(content);}catch(e){}sendAsyncMessage(${JSON.stringify(reply)},f);})();`;
        mm.loadFrameScript("data:application/javascript;charset=utf-8," + encodeURIComponent(code), false);
      } catch {
        done(null);
      }
    });
  }

  // --- Eylemler -----------------------------------------------------------------------------
  const copy = () => {
    const b = gBrowser.selectedBrowser;
    const spec = b.currentURI?.displaySpec || b.currentURI?.spec || "";
    if (!spec) return;
    Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(spec);
    say(win, "Adres kopyalandı");
  };
  const reader = () => {
    try {
      gBrowser.selectedBrowser.browsingContext.currentWindowGlobal.getActor("AboutReader").sendAsyncMessage("Reader:ToggleReaderMode", {});
    } catch (e) {
      win.console.error("[rigel] okuma modu", e);
      say(win, "Okuma modu açılamadı", true);
    }
  };
  const translate = async () => {
    const a = translationsActor(gBrowser.selectedBrowser);
    if (!a) return say(win, "Bu sayfa çevrilemez", true);
    try {
      if (a.languageState?.requestedLanguagePair) return a.restorePage();
      const from = a.languageState?.detectedLanguages?.docLangTag;
      if (from) {
        say(win, "Çevriliyor");
        await a.translate({ sourceLanguage: from, targetLanguage: targetLang() }, false);
      } else {
        doCmd(doc, "cmd_translate");
      }
    } catch (e) {
      win.console.error("[rigel] çeviri", e);
      say(win, "Sayfa çevrilemedi", true);
    }
  };
  const pip = () => {
    const PiP = win.PictureInPicture;
    const browser = gBrowser.selectedBrowser;
    if (!PiP) return say(win, "Resim içinde resim kapalı", true);
    let tgt = null;
    try {
      for (const { windowGlobal, pipCount } of PiP.windowGlobalPipCountGenerator(browser)) {
        if (pipCount > 0) { tgt = windowGlobal; break; }
      }
    } catch {}
    tgt ??= browser.browsingContext?.currentWindowGlobal;
    try {
      tgt.getActor("PictureInPictureLauncher").sendAsyncMessage("PictureInPicture:KeyToggle");
    } catch (e) {
      win.console.error("[rigel] PiP", e);
      say(win, "Resim içinde resim açılamadı", true);
    }
  };
  const shot = () => doCmd(doc, "Browser:Screenshot");

  async function applicable() {
    const tab = gBrowser.selectedTab;
    const browser = gBrowser.selectedBrowser;
    const out = [];
    const web = isWeb(tab);
    const spec = browser.currentURI?.spec ?? "";
    if (spec && !/^(about:(blank|newtab|home)|chrome:)/.test(spec)) out.push({ id: "copy", ico: "copy", label: "Adresi kopyala", run: copy });
    const rs = readerState(browser);
    if (rs) out.push({ id: "reader", ico: "reader", label: rs === "active" ? "Okuma modundan çık" : "Okuma modu", on: rs === "active", run: reader });
    const ts = web ? translateState(browser) : "";
    if (ts) out.push({ id: "translate", ico: "translate", label: ts === "active" ? "Orijinali göster" : "Sayfayı çevir", on: ts === "active", run: translate });
    if (web && Services.prefs.getBoolPref("media.videocontrols.picture-in-picture.enabled", true)) {
      const v = await probeVideo(browser);
      if (v ?? isMedia?.(tab)) out.push({ id: "pip", ico: "pip", label: "Resim içinde resim", run: pip });
    }
    if (web) out.push({ id: "shot", ico: "capture", label: "Ekran görüntüsü", run: shot });
    return out;
  }

  // --- Satır --------------------------------------------------------------------------------
  function place() {
    if (!node) return;
    const r = island.getBoundingClientRect();
    const w = node.offsetWidth;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, win.innerWidth - w - 8));
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(r.bottom + 4)}px`;
  }

  function hide() {
    win.clearTimeout(showT);
    win.clearTimeout(hideT);
    showT = hideT = 0;
    token++;
    node?.remove();
    node = null;
  }

  async function show(force = false) {
    if (blocked()) return;
    const my = ++token;
    const items = await applicable();
    if (my !== token || !items.length || blocked() || (!force && !island.matches(":hover"))) return;
    node?.remove();
    node = el(doc, "div", { class: "rigel-qa", role: "toolbar", "aria-label": "Hızlı eylemler" });
    for (const it of items) {
      node.append(el(doc, "button", {
        class: "qa-b" + (it.on ? " on" : ""), title: it.label, "aria-label": it.label,
        onmousedown: e => e.preventDefault(),
        onclick: () => { hide(); it.run(); },
      }, icon(doc, it.ico, 15)));
    }
    node.addEventListener("mouseenter", () => { win.clearTimeout(hideT); hideT = 0; });
    node.addEventListener("mouseleave", () => leave());
    doc.documentElement.append(node);
    place();
  }

  function enter() {
    win.clearTimeout(hideT);
    hideT = 0;
    if (node || showT) return;
    showT = win.setTimeout(() => { showT = 0; show(); }, DELAY);
  }
  function leave() {
    win.clearTimeout(showT);
    showT = 0;
    if (!node) {
      token++;
      return;
    }
    win.clearTimeout(hideT);
    hideT = win.setTimeout(hide, GRACE);
  }

  for (const t of triggers) {
    d.on(t, "mouseenter", enter);
    d.on(t, "mouseleave", leave);
    d.on(t, "mousedown", hide, true);
  }
  d.on(gBrowser.tabContainer, "TabSelect", hide);
  for (const ev of ["wheel", "dragstart", "blur", "keydown"]) d.on(win, ev, hide, true);
  d.add(hide);

  return { hide, show, isOpen: () => !!node, applicable, get node() { return node; } };
}

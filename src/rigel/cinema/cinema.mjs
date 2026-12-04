// Sinema modu: video sitelerinde arayüzü gizler, video dışını karartır ve hız kısayolları ([ / ] / \) sunar.
//   Rigel.cinema = { active(), enter(), exit(), toggle(), setSpeed(rate), stepSpeed(delta) }

import { el } from "../commands/ui.mjs";
import { Disposer } from "../zen/util.mjs";

const BASE = "chrome://userscripts/content/";
const SHEET = BASE + "cinema/cinema.css";
const ACTOR = "RigelCinema";
const MIN_RATE = 0.25;
const MAX_RATE = 4;

export function clampRate(rate) {
  const n = Number(rate);
  if (!Number.isFinite(n)) return 1;
  return Math.max(MIN_RATE, Math.min(MAX_RATE, Math.round(n * 100) / 100));
}

export function formatRate(rate) {
  const r = clampRate(rate);
  const s = Number.isInteger(r) ? String(r) : String(r).replace(".", ",");
  return `${s}×`;
}

function registerActor() {
  try {
    ChromeUtils.registerWindowActor(ACTOR, {
      parent: { esModuleURI: BASE + "cinema/RigelCinemaParent.sys.mjs" },
      child: { esModuleURI: BASE + "cinema/RigelCinemaChild.sys.mjs" },
      allFrames: true,
      messageManagerGroups: ["browsers"],
      safeForUntrustedWebProcess: true,
    });
  } catch (e) {
    if (e.name !== "NotSupportedError") dump(`[rigel] sinema aktörü: ${e}\n`);
  }
}

function walkContexts(rootBC) {
  const out = [];
  const queue = rootBC ? [rootBC] : [];
  while (queue.length) {
    const bc = queue.shift();
    if (!bc) continue;
    out.push(bc);
    try {
      for (const c of bc.children ?? []) queue.push(c);
    } catch {}
  }
  return out;
}

export function init(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const Rigel = (win.Rigel ??= {});
  const d = new Disposer();
  const toast = (t, o) => Rigel.toast?.(t, o);
  if (root.hasAttribute("taskbartab")) return null;

  registerActor();
  win.windowUtils.loadSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET);
  d.add(() => {
    try { win.windowUtils.removeSheetUsingURIString(SHEET, win.windowUtils.AUTHOR_SHEET); } catch {}
  });

  let on = false;
  let cinemaTab = null;
  let currentRate = 1;
  let bar = null;
  let rateBtn = null;
  let peekTimer = 0;

  function peekBar(ms = 1800) {
    if (!bar) return;
    bar.setAttribute("data-peek", "");
    win.clearTimeout(peekTimer);
    peekTimer = win.setTimeout(() => bar?.removeAttribute("data-peek"), ms);
  }

  function updateBar() {
    if (rateBtn) rateBtn.textContent = formatRate(currentRate);
  }

  function ensureBar() {
    if (bar) return bar;
    rateBtn = el(doc, "button", {
      type: "button", class: "rgl-cm-rate", title: "Normal hıza dön (1×, \\)",
      onclick: () => setSpeed(1),
    }, formatRate(currentRate));
    bar = el(doc, "div", { id: "rigel-cinema-bar", role: "toolbar", "aria-label": "Sinema modu denetimleri" },
      el(doc, "button", { type: "button", title: "Yavaşlat ([)", onclick: () => stepSpeed(-0.25) }, "−"),
      rateBtn,
      el(doc, "button", { type: "button", title: "Hızlandır (])", onclick: () => stepSpeed(0.25) }, "+"),
      el(doc, "span", { class: "rgl-cm-sep" }),
      el(doc, "button", { type: "button", title: "Tam ekran (F11)", onclick: () => doc.getElementById("View:FullScreen")?.doCommand() }, "Tam ekran"),
      el(doc, "button", { type: "button", class: "rgl-cm-exit", title: "Sinema modundan çık (Esc)", onclick: () => exit() }, "Çık"),
    );
    root.append(bar);
    return bar;
  }

  function dropBar() {
    win.clearTimeout(peekTimer);
    bar?.remove();
    bar = null;
    rateBtn = null;
  }

  async function queryContexts(browser, msg, data = {}) {
    const bcs = walkContexts(browser?.browsingContext);
    let foundRes = null;
    for (const bc of bcs) {
      const wg = bc.currentWindowGlobal;
      if (!wg) continue;
      try {
        const res = await wg.getActor(ACTOR).sendQuery(msg, data);
        if (res?.found) {
          foundRes = res;
          break;
        }
      } catch {}
    }
    return foundRes;
  }

  async function notifyExit(browser) {
    const bcs = walkContexts(browser?.browsingContext);
    for (const bc of bcs) {
      const wg = bc.currentWindowGlobal;
      if (!wg) continue;
      try {
        wg.getActor(ACTOR).sendAsyncMessage("RigelCinema:Exit", {});
      } catch {}
    }
  }

  async function enter() {
    const tab = win.gBrowser?.selectedTab;
    const browser = tab?.linkedBrowser;
    const spec = browser?.currentURI?.spec ?? "";
    if (!/^https?:/i.test(spec)) {
      toast("Sinema modu web sayfalarında çalışır", { error: true });
      return false;
    }
    if (on && cinemaTab && cinemaTab !== tab) await exit({ silent: true });
    on = true;
    cinemaTab = tab;
    currentRate = 1;
    root.setAttribute("rigel-cinema", "");
    ensureBar();

    const res = await queryContexts(browser, "RigelCinema:Enter");
    if (res?.found) {
      currentRate = clampRate(res.rate);
    } else {
      // Video yoksa bile üst çerçeve için sade karartma zaten uygundur; kullanıcıya bildir.
      const topWg = browser?.browsingContext?.currentWindowGlobal;
      try { await topWg?.getActor(ACTOR).sendQuery("RigelCinema:Enter", {}); } catch {}
    }
    updateBar();
    peekBar(2400);
    toast(res?.found ? "Sinema modu açık (Esc ile çık, [ / ] hız)" : "Sinema modu açık (Esc ile çık)");
    return true;
  }

  async function exit({ silent = false } = {}) {
    if (!on) return false;
    const prev = cinemaTab;
    on = false;
    cinemaTab = null;
    root.removeAttribute("rigel-cinema");
    dropBar();
    if (prev?.linkedBrowser) await notifyExit(prev.linkedBrowser);
    if (!silent) toast("Sinema modu kapalı");
    return true;
  }

  const toggle = () => (on ? exit() : enter());

  async function setSpeed(rate) {
    if (!on || !cinemaTab?.linkedBrowser) return null;
    const target = clampRate(rate);
    const res = await queryContexts(cinemaTab.linkedBrowser, "RigelCinema:Speed", { rate: target });
    if (!res?.found) {
      toast("Bu sayfada hızı değiştirilecek video bulunamadı");
      return null;
    }
    currentRate = clampRate(res.rate);
    updateBar();
    peekBar(1600);
    toast(`Oynatma hızı: ${formatRate(currentRate)}`);
    return currentRate;
  }

  async function stepSpeed(delta) {
    if (!on || !cinemaTab?.linkedBrowser) return null;
    const res = await queryContexts(cinemaTab.linkedBrowser, "RigelCinema:Speed", { delta });
    if (!res?.found) {
      toast("Bu sayfada hızı değiştirilecek video bulunamadı");
      return null;
    }
    currentRate = clampRate(res.rate);
    updateBar();
    peekBar(1600);
    toast(`Oynatma hızı: ${formatRate(currentRate)}`);
    return currentRate;
  }

  // Sekme değişince ya da kapanınca sinema modundan çık.
  d.on(win.gBrowser.tabContainer, "TabSelect", () => {
    if (on && win.gBrowser.selectedTab !== cinemaTab) exit({ silent: true });
  });
  d.on(win.gBrowser.tabContainer, "TabClose", e => {
    if (on && e.target === cinemaTab) exit({ silent: true });
  });

  // Sinema modundayken kısayollar: Esc çıkış, [ yavaşlat, ] hızlandır, \ sıfırla.
  d.on(win, "keydown", e => {
    if (!on || e.ctrlKey || e.altKey || e.metaKey) return;
    const tag = e.target?.localName?.toLowerCase?.() ?? "";
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      exit();
    } else if (e.key === "[") {
      e.preventDefault();
      stepSpeed(-0.25);
    } else if (e.key === "]") {
      e.preventDefault();
      stepSpeed(0.25);
    } else if (e.key === "\\") {
      e.preventDefault();
      setSpeed(1);
    }
  }, true);

  const api = {
    active: () => on,
    enter,
    exit,
    toggle,
    setSpeed,
    stepSpeed,
    _onRate(r) {
      currentRate = clampRate(r);
      updateBar();
    },
  };
  Rigel.cinema = api;
  d.add(() => {
    if (Rigel.cinema === api) delete Rigel.cinema;
  });

  let registered = [];
  function registerCommands() {
    const reg = Rigel.commands;
    if (!reg) return false;
    const put = spec => {
      reg.register(spec);
      registered.push(spec.id);
    };
    put({
      id: "cinema.toggle", label: () => (on ? "Sinema modundan çık" : "Sinema modu"),
      icon: "fullscreen", keys: ["Alt+Shift+C"], bind: true,
      sub: "arayüzü gizle, video dışını karart", keywords: "sinema cinema video tiyatro film izle odak",
      run: toggle,
    });
    put({
      id: "cinema.faster", label: "Sinema: hızı artır (+0,25×)", icon: "forward",
      keywords: "sinema hız video playback speed", when: () => on, run: () => stepSpeed(0.25),
    });
    put({
      id: "cinema.slower", label: "Sinema: hızı azalt (-0,25×)", icon: "back",
      keywords: "sinema hız video playback speed", when: () => on, run: () => stepSpeed(-0.25),
    });
    put({
      id: "cinema.resetSpeed", label: "Sinema: normal hız (1×)", icon: "undo",
      keywords: "sinema hız video sıfırla", when: () => on, run: () => setSpeed(1),
    });
    return true;
  }
  if (!registerCommands()) {
    d.on(win, "rigel:components-ready", () => registerCommands(), { once: true });
    let tries = 0;
    const t = win.setInterval(() => {
      if (registerCommands() || ++tries > 40) win.clearInterval(t);
    }, 250);
    d.add(() => win.clearInterval(t));
  }
  d.add(() => {
    for (const id of registered) Rigel.commands?.unregister?.(id);
  });

  return {
    destroy() {
      if (on) exit({ silent: true });
      dropBar();
      d.run();
    },
  };
}

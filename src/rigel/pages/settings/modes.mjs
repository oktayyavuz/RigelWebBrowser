// Ayarlar > Çalışma kipleri: kip kartları, düzenleyici, program ve alana bağlama.
import { h, icon, row, card, seg, select, watch, notify, chromeWin, LAYOUTS } from "./ui.mjs";
import { BASE_ID, FOCUS_MINUTES, effective, isBuiltin, summary } from "chrome://userscripts/content/modes/core.mjs";
import { miniature } from "chrome://userscripts/content/modes/view.mjs";

const { Modes, TOPIC } = ChromeUtils.importESModule("chrome://userscripts/content/modes/store.sys.mjs");
const KEEP = "";
const DAYS = [[1, "Pzt"], [2, "Sal"], [3, "Çar"], [4, "Per"], [5, "Cum"], [6, "Cmt"], [0, "Paz"]];
let editing = "";

const btn = (text, onclick, cls = "soft") => h("button", { type: "button", class: "btn " + cls, text, onclick });

/** Kipin tek alanı; "Değiştirme" seçilirse alan kipten çıkar. */
function field(mode, key, options, parse = v => v) {
  return seg([[KEEP, "Değiştirme"], ...options], {
    get: () => (Object.hasOwn(mode.set, key) ? mode.set[key] : KEEP),
    set: v => {
      const set = { ...mode.set };
      if (v === KEEP) delete set[key];
      else set[key] = parse(v);
      Modes.save({ ...mode, set });
    },
  });
}

function editor(m) {
  const patch = o => Modes.save({ ...m, ...o });
  const text = (key, max, placeholder) => {
    const i = h("input", { type: "text", class: "mdin", value: m[key], maxlength: String(max), placeholder, "aria-label": placeholder });
    i.addEventListener("change", () => patch({ [key]: i.value }));
    return i;
  };
  const onOff = [[true, "Açık"], [false, "Kapalı"]];
  return h("div", { class: "mded" },
    row({ label: "Ad", control: text("name", 40, "Kipin adı") }),
    row({ label: "Açıklama", control: text("note", 120, "Seçicide görünen kısa not") }),
    row({ label: "Düzen", control: select([[KEEP, "Değiştirme"], ...LAYOUTS.map(l => [l.id, l.name])], {
      get: () => m.set.layout ?? KEEP,
      set: v => {
        const set = { ...m.set };
        if (v) set.layout = v;
        else delete set.layout;
        patch({ set });
      },
    }) }),
    row({ label: "Kompakt mod", control: field(m, "compact", onOff) }),
    row({ label: "Yer imi çubuğu", control: field(m, "bookmarks", [["always", "Açık"], ["newtab", "Yeni sekmede"], ["never", "Gizli"]]) }),
    row({ label: "Web paneli şeridi", control: field(m, "rail", onOff) }),
    row({ label: "Site bildirimleri", desc: "Sessizken gelen bildirimler gösterilmez, sonradan da listelenmez.", control: field(m, "quiet", [[false, "Gelsin"], [true, "Sessiz"]]) }),
    row({ label: "Yan yana açınca", desc: "Yeni bölünmüş görünümlerde soldaki sayfanın payı.", control: field(m, "split", [[50, "Eşit"], [67, "Sol geniş"], [33, "Sağ geniş"]]) }),
    row({ label: "Tema", control: field(m, "theme", [["dark", "Koyu"], ["light", "Açık"]]) }),
    row({ label: "Sağda açılacak panel", control: seg([["", "Değiştirme"], ["notes", "Notlar"], ["web", "Web paneli"], ["none", "Kapalı"]], { get: () => m.panel, set: v => patch({ panel: v }) }) }),
    row({ label: "Odak oturumu başlat", desc: "Engel listendeki siteler süre boyunca kapanır. Kipten çıkman oturumu bitirmez.",
      control: seg(FOCUS_MINUTES.map(n => [n, n ? `${n} dk` : "Yok"]), { get: () => m.focus, set: v => patch({ focus: v }) }) }));
}

function modeCard(m) {
  const mini = miniature(document);
  mini.update(effective(m, Modes.baseState()), m.panel);
  const on = Modes.activeId() === m.id;
  const open = editing === m.id;
  const facts = summary(m).join(" · ");
  const actions = h("div", { class: "mdact" }, on ? h("span", { class: "mdon", text: "Açık" }) : btn("Geç", () => Modes.apply(m.id)));
  if (m.id !== BASE_ID) {
    const e = btn(open ? "Kapat" : "Düzenle", () => {
      editing = open ? "" : m.id;
      Modes.changed();
    }, "ghost");
    e.setAttribute("aria-expanded", String(open));
    actions.append(e);
  }
  if (m.changed) actions.append(btn("İlk haline döndür", () => Modes.remove(m.id), "ghost"));
  if (m.own) actions.append(btn("Sil", async () => {
    const ok = await chromeWin()?.Rigel?.dialog?.confirm({ title: `${m.name} silinsin mi?`, message: "Bu kipin ayarları, programı ve alan bağları kaldırılır.", okLabel: "Kipi sil", danger: true });
    if (!ok) return;
    Modes.remove(m.id);
    notify(`${m.name} silindi`);
  }, "ghost"));
  const c = h("article", { class: "mdcard" + (on ? " on" : "") + (open ? " open" : "") },
    h("div", { class: "mdtop" }, mini.node, h("div", { class: "mdtxt" }, h("h3", { text: m.name }), m.note && h("p", { text: m.note }), facts && h("small", { text: facts }), actions)),
    open && editor(m));
  c.dataset.keywords = `kip çalışma modu ${m.name} ${m.note} ${facts}`;
  return c;
}

function ruleRow(r, i, rules) {
  const put = o => {
    const next = { ...r, ...o };
    if (!next.days.length) return notify("En az bir gün seçili kalmalı", false);
    if (next.from === next.to) return notify("Başlangıç ve bitiş aynı olamaz", false);
    Modes.setSchedule(rules.map((x, k) => (k === i ? next : x)));
    Modes.changed();
    return null;
  };
  const time = (key, label) => {
    const t = h("input", { type: "time", class: "mdtime", value: r[key], "aria-label": label });
    t.addEventListener("change", () => t.value && put({ [key]: t.value }));
    return t;
  };
  return h("div", { class: "mdrule" },
    select(Modes.list().filter(m => m.id !== BASE_ID).map(m => [m.id, m.name]), { get: () => r.mode, set: v => put({ mode: v }) }),
    h("div", { class: "mddays", role: "group", "aria-label": "Günler" }, DAYS.map(([d, t]) => {
      const on = r.days.includes(d);
      return h("button", { type: "button", class: on ? "on" : "", text: t, "aria-pressed": String(on), onclick: () => put({ days: on ? r.days.filter(x => x !== d) : [...r.days, d] }) });
    })),
    h("span", { class: "mdspan" }, time("from", "Başlangıç"), "–", time("to", "Bitiş")),
    h("button", { type: "button", class: "iconbtn", title: "Kuralı sil", "aria-label": "Kuralı sil", onclick: () => {
      Modes.setSchedule(rules.filter((_, k) => k !== i));
      Modes.changed();
    } }, icon("close", 14)));
}

export function kipler() {
  const cards = h("div", { class: "mdcards" });
  const sched = h("div", { class: "mdrules" });
  const spaces = h("div", { class: "mdrules" });
  const paint = () => {
    // Açık düzenleyicide odak yerinde kalsın.
    const at = [...cards.querySelectorAll("button, input, select")].indexOf(document.activeElement);
    cards.replaceChildren(...Modes.list().map(modeCard));
    if (at >= 0) cards.querySelectorAll("button, input, select")[at]?.focus({ preventScroll: true });
    const rules = Modes.schedule();
    sched.replaceChildren(...rules.map(ruleRow), rules.length ? "" : h("p", { class: "hint", text: "Program yok. Örneğin hafta içi 09:00 ile 18:00 arasında Geliştirme kipi kendiliğinden açılabilir." }));
    const map = Modes.spaceMap();
    spaces.replaceChildren(...(chromeWin()?.Rigel?.spaces?.list() ?? []).map(s =>
      row({ label: `${s.icon} ${s.name}`, control: select([["", "Kip yok"], ...Modes.list().filter(m => m.id !== BASE_ID).map(m => [m.id, m.name])], {
        get: () => map[s.id] ?? "", set: v => Modes.bindSpace(s.id, v),
      }) })));
  };
  paint();
  watch(["topic:" + TOPIC, "rigel.spaces"], paint);
  return [
    cards,
    card(null, row({ id: "modeNew", label: "Şu anki halden yeni kip", desc: "Düzen, kompakt mod, yer imi çubuğu, web panelleri ve bildirim ayarı kaydedilir.", keywords: "kip yeni oluştur kaydet mode",
      control: btn("Yeni kip", async () => {
        const name = await chromeWin()?.Rigel?.dialog?.prompt({ title: "Yeni kip", label: "Kipin adı", placeholder: "Örneğin Fatura günü", required: true, okLabel: "Oluştur" });
        if (!name) return;
        editing = Modes.create(name).id;
        Modes.changed();
      }, "") }),
      row({ id: "modeChip", label: "Şeritte göster", desc: "Açık kipin küçük pencere resmi ve adı. Tıklayınca seçici açılır.", keywords: "kip gösterge şerit düğme",
        control: seg([["auto", "Kip açıkken"], ["always", "Her zaman"], ["hidden", "Gizli"]], {
          get: () => Services.prefs.getStringPref("rigel.modes.chip", "auto"), set: v => Services.prefs.setStringPref("rigel.modes.chip", v), names: ["rigel.modes.chip"],
        }) })),
    card("Program", row({ id: "modeSchedule", label: "Saatine göre kendiliğinden geç", desc: "Elle seçtiğin kip bir sonraki başlangıç ya da bitiş saatine kadar durur.", keywords: "kip program saat gün zamanla otomatik", stack: true, control: sched }),
      h("div", { class: "mdadd" }, btn("Kural ekle", () => {
        Modes.setSchedule([...Modes.schedule(), { mode: "gelistirme", days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" }]);
        Modes.changed();
      }))),
    card("Alanlar", row({ id: "modeSpaces", label: "Alana geçince kipi aç", desc: "Bağlı alandan çıkınca Günlük ayarlarına dönülür.", keywords: "kip alan workspace bağla", stack: true, control: spaces })),
  ];
}

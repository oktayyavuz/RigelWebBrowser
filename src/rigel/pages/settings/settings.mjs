// Ayarlar sayfası: sol gezinme, #bölüm yönlendirmesi ve tüm ayarlarda arama.
import { h, icon, logo, disposeAll, chromeWin } from "./ui.mjs";
import { SECTIONS, GROUPS, fold, openAdvanced } from "./sections.mjs";

const nav = document.getElementById("nav");
const main = document.getElementById("main");
const find = id => SECTIONS.find(s => s.id === id) ?? SECTIONS[0];

const search = h("input", { type: "search", placeholder: "Ayarlarda ara", spellcheck: "false", "aria-label": "Ayarlarda ara" });
const links = h("div", { class: "links" }, Object.entries(GROUPS).flatMap(([gid, glabel]) => [
  h("div", { class: "lgroup" + (gid === "kisisel" ? " hot" : ""), text: glabel }),
  ...SECTIONS.filter(s => s.group === gid).map(s => {
    const a = h("a", { href: "#" + s.id }, icon(s.icon), s.title);
    a.dataset.id = s.id;
    return a;
  }),
]));
nav.append(
  h("header", {}, logo(24), h("h1", { text: "Ayarlar" })),
  h("label", { class: "search" }, icon("search", 15), search),
  links,
  h("div", { class: "foot" },
    h("a", { href: "#modlar", class: "store", onclick: e => { e.preventDefault(); chromeWin()?.Rigel?.mods?.openStore?.(); } }, icon("brush", 15), "Mod mağazası"),
    h("a", { href: "about:preferences", class: "adv", onclick: e => { e.preventDefault(); openAdvanced(); } }, icon("external", 15), "Gelişmiş ayarlar")));

function renderSection(s) {
  disposeAll();
  document.title = `${s.title} · Ayarlar`;
  for (const a of links.querySelectorAll("a")) {
    a.classList.toggle("on", a.dataset.id === s.id);
    if (a.dataset.id === s.id) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  main.replaceChildren(h("header", { class: "phead" }, h("h2", { text: s.title }), h("p", { text: s.description })), ...s.build());
}

// Eşleşen kelimeleri etiket ve açıklama metninde işaretler (CSS Özel Vurgu API'si; DOM'a dokunmaz).
// Katlanmış metin özgün metinle aynı uzunlukta olmayabilir (İ gibi), bu yüzden karakter karakter eşlenir.
function foldMap(text) {
  let out = "";
  const map = [];
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i]);
    for (let k = 0; k < f.length; k++) { out += f[k]; map.push(i); }
  }
  return { out, map };
}
function paintMarks(root, words) {
  if (!globalThis.CSS?.highlights || typeof Highlight === "undefined") return;
  const ranges = [];
  for (const host of root.querySelectorAll(".row:not([hidden]) > .txt b, .row:not([hidden]) > .txt small, .card:not([hidden]) .chead h2")) {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const { out, map } = foldMap(n.data);
      for (const w of words) {
        for (let at = out.indexOf(w); at !== -1; at = out.indexOf(w, at + w.length)) {
          const r = new Range();
          r.setStart(n, map[at]);
          r.setEnd(n, map[at + w.length - 1] + 1);
          ranges.push(r);
        }
      }
    }
  }
  CSS.highlights.set("srch", new Highlight(...ranges));
}
const clearMarks = () => globalThis.CSS?.highlights?.delete("srch");

function renderSearch(q) {
  disposeAll();
  document.title = "Ayarlarda ara";
  const words = fold(q.trim()).split(/\s+/).filter(Boolean);
  const out = [];
  for (const s of SECTIONS) {
    const nodes = s.build();
    const wrap = h("div", {}, nodes);
    // Aranabilir her öğe data-keywords taşır; tüm kelimeleri içermeyenler gizlenir, boşalan kartlar da.
    let any = 0;
    for (const el of wrap.querySelectorAll("[data-keywords]")) {
      const hay = fold(el.dataset.keywords + " " + s.title);
      const ok = words.every(w => hay.includes(w));
      el.hidden = !ok;
      if (ok) any++;
    }
    for (const c of wrap.querySelectorAll(".card")) {
      if (c.querySelector("[data-keywords]:not([hidden])") == null && c.querySelector("[data-keywords]")) c.hidden = true;
    }
    if (!any) continue;
    // Her eşleşen satıra bölümü gösteren bağ: tıklayınca bölüme gidip satıra kayar.
    for (const r of wrap.querySelectorAll(".row[data-row]:not([hidden])")) {
      if (!r.dataset.row) continue;
      r.classList.add("hit");
      r.append(h("a", { class: "goto", href: `#${s.id}/${r.dataset.row}`, title: `${s.title} bölümünde göster`, "aria-label": `${s.title} bölümünde göster` }, icon("arrow", 13)));
    }
    out.push(h("div", { class: "group" }, h("a", { class: "gtitle", href: "#" + s.id }, icon(s.icon, 15), s.title), wrap));
  }
  main.replaceChildren(h("header", { class: "phead" }, h("h2", { text: "Arama sonuçları" }),
    h("p", { text: out.length ? "Enter ilk sonuca götürür; satırın sağındaki oka basınca bölümünde açılır." : "" })),
    ...(out.length ? out : [h("p", { class: "hint", text: `"${q.trim()}" için ayar bulunamadı.` })]));
  paintMarks(main, words);
}

function route() {
  const [id, anchor] = decodeURIComponent(location.hash.slice(1)).split("/");
  if (search.value) search.value = "";
  clearMarks();
  renderSection(find(id));
  window.scrollTo(0, 0);
  links.querySelector("a.on")?.scrollIntoView({ block: "nearest" });
  // #bölüm/bağ: ilgili kartı görünüme getir (ör. studyo/renkler); satır kısa süre vurgulanır.
  if (anchor) requestAnimationFrame(() => {
    const t = main.querySelector(`[data-anchor="${CSS.escape(anchor)}"], [data-row="${CSS.escape(anchor)}"]`);
    if (!t) return;
    t.scrollIntoView({ block: "center" });
    t.classList.add("flash");
    setTimeout(() => t.classList.remove("flash"), 1600);
  });
}

search.addEventListener("input", () => (search.value.trim() ? renderSearch(search.value) : route()));
search.addEventListener("keydown", e => {
  if (e.key === "Escape" && search.value) { search.value = ""; route(); }
  if (e.key === "Enter" && search.value) {
    const first = main.querySelector("a.goto");
    if (first) { e.preventDefault(); location.hash = first.getAttribute("href").slice(1); }
  }
});
addEventListener("hashchange", route);
addEventListener("keydown", e => {
  if ((e.ctrlKey && e.key === "f") || (e.key === "/" && !/^(input|select|textarea)$/i.test(e.target.tagName))) {
    e.preventDefault();
    search.focus();
  }
});
route();

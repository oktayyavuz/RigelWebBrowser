// Pencere minyatürü: parçalar sabit kalır, kip değişince yeni yerlerine kayar. Seçici ve ayar sayfası kullanır.

import { scene } from "./core.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
const PARTS = ["page", "bar", "side", "tabs", "address", "marks", "rail", "panel", "dock"];
const ORDER = ["page", "bar", "side", "marks", "rail", "panel", "dock", "tabs", "address"];

export function miniature(doc, { small = false } = {}) {
  const node = doc.createElementNS(HTML, "span");
  node.className = "rgl-mini" + (small ? " small" : "");
  node.setAttribute("aria-hidden", "true");
  const parts = {};
  for (const name of ORDER) {
    const p = doc.createElementNS(HTML, "span");
    p.className = "p " + name;
    if (!small && (name === "page" || name === "panel" || name === "tabs")) {
      for (let i = 0; i < 4; i++) p.append(doc.createElementNS(HTML, "i"));
    }
    parts[name] = p;
    node.append(p);
  }

  return {
    node,
    update(state, panel) {
      const s = scene(state, panel);
      node.dataset.panel = panel || "none";
      node.dataset.layout = state.layout;
      for (const name of PARTS) {
        const r = s[name];
        const p = parts[name];
        p.classList.toggle("off", !r);
        if (!r) continue; // son yerinde solar
        p.style.left = r.x + "%";
        p.style.top = r.y + "%";
        p.style.width = r.w + "%";
        p.style.height = r.h + "%";
      }
    },
  };
}

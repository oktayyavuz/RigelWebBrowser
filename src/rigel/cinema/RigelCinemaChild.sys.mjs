// Sinema modu içerik aktörü: sayfadaki ana <video> öğesini bulur, dışındaki her şeyi karartır ve hız denetimi sağlar.

const STYLE_ID = "rigel-cinema-page-style";
const BACKDROP_ID = "rigel-cinema-backdrop";
const STAGE_ATTR = "data-rigel-cinema-stage";
const ANCESTOR_ATTR = "data-rigel-cinema-ancestor";

const PAGE_CSS = `
#${BACKDROP_ID} {
  position: fixed !important;
  inset: 0 !important;
  z-index: 2147483000 !important;
  background: rgba(0, 0, 0, 0.92) !important;
  pointer-events: auto !important;
}
[${ANCESTOR_ATTR}] {
  z-index: 2147483001 !important;
  overflow: visible !important;
  contain: none !important;
}
[${STAGE_ATTR}] {
  position: relative !important;
  z-index: 2147483002 !important;
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.85) !important;
}
`;

function pickVideo(doc) {
  const videos = [...doc.querySelectorAll("video")];
  if (!videos.length) return null;
  let best = null;
  let bestScore = -1;
  for (const v of videos) {
    const r = v.getBoundingClientRect();
    const area = Math.max(0, r.width) * Math.max(0, r.height);
    if (area < 12000 && v.paused) continue;
    const score = area + (v.paused ? 0 : 1e9) + (v.readyState >= 2 ? 1e6 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best ?? videos[0];
}

function pickStage(video) {
  if (!video) return null;
  const vr = video.getBoundingClientRect();
  let cur = video;
  // Video kontrollerini de kapsayan en yakın oynatıcı kapsayıcısına çık (tüm sayfayı almadan).
  for (let i = 0; i < 4 && cur.parentElement && cur.parentElement !== video.ownerDocument.body; i++) {
    const p = cur.parentElement;
    const pr = p.getBoundingClientRect();
    if (pr.width > 0 && pr.height > 0 && pr.width <= Math.max(vr.width * 1.25, vr.width + 80) && pr.height <= Math.max(vr.height * 1.35, vr.height + 110)) {
      cur = p;
    } else {
      break;
    }
  }
  return cur;
}

export class RigelCinemaChild extends JSWindowActorChild {
  #active = false;
  #video = null;

  #cleanup() {
    const doc = this.document;
    if (!doc) return;
    doc.getElementById(STYLE_ID)?.remove();
    doc.getElementById(BACKDROP_ID)?.remove();
    for (const el of doc.querySelectorAll(`[${STAGE_ATTR}]`)) el.removeAttribute(STAGE_ATTR);
    for (const el of doc.querySelectorAll(`[${ANCESTOR_ATTR}]`)) el.removeAttribute(ANCESTOR_ATTR);
    this.#active = false;
    this.#video = null;
  }

  #enter() {
    const doc = this.document;
    if (!doc || !doc.body) return { found: false, rate: 1 };
    this.#cleanup();
    const video = pickVideo(doc);
    this.#active = true;
    this.#video = video;

    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = PAGE_CSS;
    (doc.head || doc.documentElement).append(style);

    const backdrop = doc.createElement("div");
    backdrop.id = BACKDROP_ID;
    backdrop.setAttribute("aria-hidden", "true");
    doc.body.append(backdrop);

    if (video) {
      const stage = pickStage(video);
      stage.setAttribute(STAGE_ATTR, "");
      let anc = stage.parentElement;
      while (anc && anc !== doc.documentElement) {
        anc.setAttribute(ANCESTOR_ATTR, "");
        anc = anc.parentElement;
      }
      try {
        stage.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      } catch {}
    }

    return { found: !!video, rate: video ? Number(video.playbackRate) || 1 : 1 };
  }

  #setSpeed({ rate, delta }) {
    const doc = this.document;
    if (!doc) return { found: false, rate: 1 };
    const video = (this.#video && this.#video.isConnected) ? this.#video : pickVideo(doc);
    if (!video) return { found: false, rate: 1 };
    this.#video = video;
    const base = Number(video.playbackRate) || 1;
    const raw = typeof rate === "number" ? rate : base + (Number(delta) || 0);
    const next = Math.max(0.25, Math.min(4, Math.round(raw * 100) / 100));
    video.playbackRate = next;
    return { found: true, rate: next };
  }

  receiveMessage(message) {
    switch (message.name) {
      case "RigelCinema:Enter":
        return this.#enter();
      case "RigelCinema:Exit":
        this.#cleanup();
        return { ok: true };
      case "RigelCinema:Speed":
        return this.#setSpeed(message.data ?? {});
      default:
        return null;
    }
  }

  didDestroy() {
    this.#cleanup();
  }
}

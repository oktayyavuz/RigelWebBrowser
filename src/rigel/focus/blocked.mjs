// Engel sayfası: kalan süre, geri dön ve onaylı "Oturumu bitir". Oturum bitince siteye gitme bağlantısı çıkar.
import { endsAt, fmt } from "chrome://userscripts/content/focus/focus.mjs";

const $ = id => document.getElementById(id);
const target = (() => {
  try {
    const u = new URL(new URLSearchParams(location.search).get("u") ?? "");
    return /^https?:$/.test(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
})();
let host = "";
try {
  host = new URL(target).hostname.replace(/^www\./, "");
} catch {}
$("host").textContent = host || "Bu site";

const total = Number(Services.prefs.getIntPref("rigel.focus.minutes", 25)) * 60000;
const circ = 377;
let ended = false;

function tick() {
  const left = endsAt() - Date.now();
  if (left <= 0) {
    if (!ended) over();
    return;
  }
  $("time").textContent = fmt(left);
  $("arc").style.strokeDashoffset = String(circ * (1 - Math.min(1, left / Math.max(total, left))));
}

function over() {
  ended = true;
  $("time").textContent = "00:00";
  $("arc").style.strokeDashoffset = String(circ);
  $("title").textContent = "Odak oturumu bitti";
  $("end").hidden = true;
  $("confirm").hidden = true;
  $("back").hidden = true;
  if (target) {
    $("after").hidden = false;
    $("go").href = target;
    $("go").addEventListener("click", e => {
      e.preventDefault();
      location.replace(target);
    });
  }
}

$("back").addEventListener("click", () => {
  if (history.length > 1) history.back();
  else location.replace("chrome://rigel/content/newtab/newtab.html");
});
$("end").addEventListener("click", () => {
  $("confirm").hidden = false;
  $("end").hidden = true;
  $("no").focus();
});
$("no").addEventListener("click", () => {
  $("confirm").hidden = true;
  $("end").hidden = false;
});
$("yes").addEventListener("click", () => {
  const w = Services.wm.getMostRecentWindow("navigator:browser");
  if (w?.Rigel?.focus) w.Rigel.focus.end();
  else Services.prefs.clearUserPref("rigel.focus.endsAt");
  if (target) location.replace(target);
});

if (endsAt() <= Date.now()) over();
else tick();
setInterval(tick, 500);

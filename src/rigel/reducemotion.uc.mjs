// ==UserScript==
// @name           Rigel hareketi azalt
// @description    Ayarlar'daki "Animasyonları azalt" (rigel.reduceMotion) ve sistem tercihine göre data-rigel-reduce-motion yazar
// ==/UserScript==

import { init } from "chrome://userscripts/content/theme/reducemotion.mjs";

const off = init(window);
window.addEventListener("unload", off, { once: true });

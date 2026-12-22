// Test profili: Rigel kaynağı + isteğe bağlı ek pencere betiği. Kullanıcı profiline dokunmaz.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const FIREFOX = process.env.RIGEL_FIREFOX ?? path.join(ROOT, "proto/firefox-161");
export const SRC = path.join(ROOT, "src/rigel");

export function makeProfile(name, { prefs = {}, src = SRC, script = null } = {}) {
  const profile = path.join(ROOT, "proto", `profile-e2e-${name}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = path.join(profile, "chrome");
  for (const d of ["CSS", "resources", "JS"]) fs.mkdirSync(path.join(chrome, d), { recursive: true });
  fs.symlinkSync(path.join(ROOT, "vendor/fx-autoconfig/profile/chrome/utils"), path.join(chrome, "utils"));
  for (const e of fs.readdirSync(src)) fs.symlinkSync(path.join(src, e), path.join(chrome, "JS", e));
  if (script) fs.copyFileSync(script, path.join(chrome, "JS", "zz-test.uc.mjs"));
  fs.copyFileSync(path.join(ROOT, "prefs/rigel.js"), path.join(FIREFOX, "browser/defaults/preferences/rigel.js"));
  const all = {
    "browser.dom.window.dump.enabled": true, "rigel.welcome.done": true, "browser.shell.checkDefaultBrowser": false,
    "toolkit.startup.max_resumed_crashes": -1, "app.update.enabled": false, "browser.sessionstore.resume_from_crash": false, ...prefs,
  };
  fs.writeFileSync(path.join(profile, "user.js"), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
  return profile;
}

/** RIGEL_SANAL=1: başsız kip yerine ayrı bir D-Bus oturumunda sanal KWin (masaüstünde pencere açılmaz, animasyonlar gerçekten çizilir). */
export function command(args) {
  const ff = path.join(FIREFOX, "firefox");
  if (!process.env.RIGEL_SANAL) return [ff, ["--headless", ...args]];
  const sock = `rigel-test-${process.pid}`;
  const inner = [ff, ...args].map(a => `'${a}'`).join(" ");
  return ["dbus-run-session", ["--", "kwin_wayland", "--virtual", "--no-lockscreen", "--no-global-shortcuts", "--width", "1400", "--height", "900",
    "--socket", sock, "--exit-with-session", `env -u DISPLAY MOZ_ENABLE_WAYLAND=1 GDK_BACKEND=wayland WAYLAND_DISPLAY=${sock} ${inner}`]];
}

/** Firefox'u başsız çalıştırıp çıkmasını bekler; çıktıyı döndürür. */
export function runToEnd(profile, { env = {}, timeout = 240_000 } = {}) {
  return new Promise(resolve => {
    const p = spawn(...command(["-no-remote", "-purgecaches", "--profile", profile]),
      { env: { ...process.env, MOZ_HEADLESS_WIDTH: "1400", MOZ_HEADLESS_HEIGHT: "900", ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", d => { out += d; });
    const t = setTimeout(() => p.kill("SIGTERM"), timeout);
    p.on("exit", () => { clearTimeout(t); resolve(out); });
  });
}

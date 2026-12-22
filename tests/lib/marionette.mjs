// Küçük Marionette istemcisi: Rigel'i ayrı bir profille başsız açar ve pencere içinde betik çalıştırır.
// Bağımlılık yok. Kullanıcının profiline ve açık Rigel'e dokunmaz (kendi profili, kendi kapısı, -no-remote).
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIREFOX = process.env.RIGEL_FIREFOX ?? path.join(ROOT, "proto/firefox-161");

const sleep = ms => new Promise(r => setTimeout(r, ms));

class Client {
  #sock; #buf = Buffer.alloc(0); #id = 0; #wait = new Map(); #hello;
  constructor(sock) {
    this.#sock = sock;
    this.hello = new Promise(r => { this.#hello = r; });
    sock.on("data", d => { this.#buf = Buffer.concat([this.#buf, d]); this.#drain(); });
    sock.on("close", () => { for (const { no } of this.#wait.values()) no(new Error("bağlantı kapandı")); this.#wait.clear(); });
    sock.on("error", () => {});
  }
  #drain() {
    for (;;) {
      const i = this.#buf.indexOf(58); // ':'
      if (i < 0) return;
      const n = Number(this.#buf.subarray(0, i).toString());
      if (this.#buf.length < i + 1 + n) return;
      const msg = JSON.parse(this.#buf.subarray(i + 1, i + 1 + n).toString());
      this.#buf = this.#buf.subarray(i + 1 + n);
      if (!Array.isArray(msg)) { this.#hello(msg); continue; }
      const [, id, err, res] = msg;
      const w = this.#wait.get(id);
      this.#wait.delete(id);
      if (err) w?.no(new Error(`${err.error}: ${err.message}\n${err.stacktrace ?? ""}`));
      else w?.ok(res);
    }
  }
  send(name, params = {}) {
    const id = ++this.#id;
    const s = Buffer.from(JSON.stringify([0, id, name, params]));
    this.#sock.write(Buffer.concat([Buffer.from(`${s.length}:`), s]));
    return new Promise((ok, no) => this.#wait.set(id, { ok, no }));
  }
  close() { this.#sock.destroy(); }
}

async function connect(port, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const sock = await new Promise((ok, no) => {
        const s = net.connect(port, "127.0.0.1", () => ok(s));
        s.on("error", no);
      });
      const c = new Client(sock);
      await c.hello;
      return c;
    } catch { await sleep(250); }
  }
  throw new Error("Marionette'e bağlanılamadı");
}

/** Temiz profille Rigel açar. prefs: { ad: değer }. */
export async function launch({ name = "test", prefs = {}, width = 1400, height = 900, port = 2900 + Math.floor(Math.random() * 500), src = path.join(ROOT, "src/rigel"), utils = path.join(ROOT, "vendor/fx-autoconfig/profile/chrome/utils"), keep = false, wait = true } = {}) {
  const profile = path.join(ROOT, "proto", `profile-e2e-${name}`);
  if (!keep) fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(path.join(profile, "chrome/CSS"), { recursive: true });
  fs.mkdirSync(path.join(profile, "chrome/resources"), { recursive: true });
  for (const [to, link] of [[utils, "utils"], [src, "JS"]]) {
    const l = path.join(profile, "chrome", link);
    fs.rmSync(l, { force: true });
    fs.symlinkSync(to, l);
  }
  fs.copyFileSync(path.join(ROOT, "prefs/rigel.js"), path.join(FIREFOX, "browser/defaults/preferences/rigel.js"));
  const all = {
    "marionette.port": port, "browser.dom.window.dump.enabled": true, "rigel.welcome.done": true,
    "browser.shell.checkDefaultBrowser": false, "toolkit.startup.max_resumed_crashes": -1,
    "app.update.enabled": false, "browser.sessionstore.resume_from_crash": false, ...prefs,
  };
  fs.writeFileSync(path.join(profile, "user.js"), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
  fs.rmSync(path.join(profile, "startupCache"), { recursive: true, force: true });
  const proc = spawn(path.join(FIREFOX, "firefox"), ["--headless", "--marionette", "-no-remote", "-purgecaches",
    "--window-size", `${width},${height}`, "--name", "rigel-e2e", "--profile", profile],
    { env: { ...process.env, MOZ_HEADLESS_WIDTH: String(width), MOZ_HEADLESS_HEIGHT: String(height), MOZ_NO_REMOTE: "1", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  const log = [];
  for (const s of [proc.stdout, proc.stderr]) s.on("data", d => log.push(d.toString()));
  const exited = new Promise(r => proc.on("exit", r));
  let c;
  try {
    c = await connect(port, 40000);
    await c.send("WebDriver:NewSession", { capabilities: { alwaysMatch: {} } });
    await c.send("Marionette:SetContext", { value: "chrome" });
    await c.send("WebDriver:SetTimeouts", { script: 120000 });
  } catch (e) {
    proc.kill("SIGKILL");
    throw new Error(`${e.message}\n${log.join("").slice(-3000)}`);
  }
  const api = {
    client: c, proc, profile, sleep,
    log: () => log.join(""),
    /** Pencere kapsamında async işlev çalıştırır: fn(args) → JSON'a çevrilebilir değer. */
    async run(fn, ...args) {
      const r = await c.send("WebDriver:ExecuteAsyncScript", {
        script: `const cb = arguments[arguments.length - 1]; const a = [...arguments].slice(0, -1);
          (async () => (${fn}).apply(null, a))().then(v => cb({ v }), e => cb({ e: String(e) + "\\n" + (e?.stack ?? "") }));`,
        args, newSandbox: true, sandbox: "system",
      });
      const o = r.value ?? r;
      if (o?.e) throw new Error(o.e);
      return o?.v;
    },
    async shot(file) {
      const r = await c.send("WebDriver:TakeScreenshot", { full: false, hash: false });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(r.value, "base64"));
      return file;
    },
    async handles() { return c.send("WebDriver:GetWindowHandles"); },
    async close() {
      try { await Promise.race([c.send("Marionette:Quit", { flags: ["eForceQuit"] }), sleep(6000)]); } catch {}
      c.close();
      const t = setTimeout(() => proc.kill("SIGKILL"), 5000);
      await exited;
      clearTimeout(t);
    },
  };
  // Düzen hazır olana kadar bekle.
  if (wait) for (let i = 0; i < 80; i++) {
    if (await api.run(() => document.documentElement.hasAttribute("data-rigel-ready"))) break;
    await sleep(150);
  }
  await sleep(700);
  return api;
}

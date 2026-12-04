import test from "node:test";
import assert from "node:assert/strict";
import { FORMAT, VERSION, isAllowedPref, buildSnapshot, parseSnapshot } from "../backup.mjs";

test("isAllowedPref permits rigel.* except transient keys and whitelisted safe prefs only", () => {
  assert.equal(isAllowedPref("rigel.layout"), true);
  assert.equal(isAllowedPref("rigel.look"), true);
  assert.equal(isAllowedPref("rigel.memory.mode"), true);
  assert.equal(isAllowedPref("rigel.focus.endsAt"), false);
  assert.equal(isAllowedPref("rigel.look.undo"), false);
  assert.equal(isAllowedPref("browser.startup.page"), true);
  assert.equal(isAllowedPref("devtools.debugger.remote-enabled"), false);
  assert.equal(isAllowedPref("xpinstall.signatures.required"), false);
  assert.equal(isAllowedPref("security.sandbox.content.level"), false);
});

test("buildSnapshot filters disallowed keys and sorts keys", () => {
  const snap = buildSnapshot({
    rigelVersion: "0.2.0",
    prefs: {
      "rigel.theme": "dark",
      "rigel.focus.endsAt": "123456",
      "devtools.chrome.enabled": true,
      "browser.startup.page": 3,
      "rigel.accent": "lime",
    },
  });
  assert.equal(snap.format, FORMAT);
  assert.equal(snap.version, VERSION);
  assert.deepEqual(Object.keys(snap.prefs), ["browser.startup.page", "rigel.accent", "rigel.theme"]);
});

test("parseSnapshot validates format/version and skips unsafe or bad-type prefs", () => {
  assert.throws(() => parseSnapshot("not json"), /Geçersiz JSON/);
  assert.throws(() => parseSnapshot(JSON.stringify({ format: "other", version: 1, prefs: {} })), /Rigel ayar yedeği değil/);
  assert.throws(() => parseSnapshot(JSON.stringify({ format: FORMAT, version: 99, prefs: {} })), /Desteklenmeyen/);

  const raw = JSON.stringify({
    format: FORMAT,
    version: VERSION,
    rigelVersion: "0.2.0",
    prefs: {
      "rigel.layout": "ada",
      "rigel.reduceBlur": true,
      "rigel.memory.autoUnloadMinutes": 10,
      "rigel.badFloat": 1.5,
      "rigel.badObj": { a: 1 },
      "devtools.debugger.prompt-connection": false,
    },
  });
  const parsed = parseSnapshot(raw);
  assert.equal(parsed.count, 3);
  assert.equal(parsed.skipped, 3);
  assert.deepEqual(parsed.prefs, {
    "rigel.layout": "ada",
    "rigel.reduceBlur": true,
    "rigel.memory.autoUnloadMinutes": 10,
  });
});

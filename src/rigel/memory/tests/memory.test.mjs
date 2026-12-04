import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMode, prefsForMode, BALANCED_PREFS, AGGRESSIVE_PREFS, MANAGED_PREFS } from "../saver.mjs";
import { normalizeDupUrl, findDuplicateIndices, isNever } from "../unload.mjs";

test("normalizeMode handles tiers and legacy boolean", () => {
  assert.equal(normalizeMode("balanced"), "balanced");
  assert.equal(normalizeMode("aggressive"), "aggressive");
  assert.equal(normalizeMode("off"), "off");
  assert.equal(normalizeMode("", true), "aggressive");
  assert.equal(normalizeMode("", false), "off");
  assert.equal(normalizeMode("invalid", true), "aggressive");
});

test("balanced mode preserves Fission isolation while disabling prelaunch", () => {
  const b = prefsForMode("balanced");
  assert.equal(b["dom.ipc.processPrelaunch.enabled"], false);
  assert.equal("fission.webContentIsolationStrategy" in b, false);
  const a = prefsForMode("aggressive");
  assert.equal(a["fission.webContentIsolationStrategy"], 2);
  assert.equal(a["dom.ipc.processCount"], 4);
  assert.deepEqual(prefsForMode("off"), {});
  for (const k of [...Object.keys(BALANCED_PREFS), ...Object.keys(AGGRESSIVE_PREFS)]) {
    assert.ok(MANAGED_PREFS.includes(k));
  }
});

test("normalizeDupUrl strips hash and ignores non-web schemes", () => {
  assert.equal(normalizeDupUrl("https://example.com/a#sec1"), "https://example.com/a");
  assert.equal(normalizeDupUrl("https://example.com/a#sec2"), "https://example.com/a");
  assert.equal(normalizeDupUrl("about:blank"), "");
  assert.equal(normalizeDupUrl("chrome://rigel/content/newtab/newtab.html"), "");
});

test("findDuplicateIndices keeps selected, pinned, and most recently accessed tabs", () => {
  const tabs = [
    { url: "https://tal.oktaydev.com/", selected: false, pinned: false, lastAccessed: 100 },
    { url: "https://tal.oktaydev.com/#top", selected: true, pinned: false, lastAccessed: 50 },
    { url: "https://tal.oktaydev.com/", selected: false, pinned: false, lastAccessed: 200 },
    { url: "https://kick.com/a", selected: false, pinned: true, lastAccessed: 10 },
    { url: "https://kick.com/a", selected: false, pinned: false, lastAccessed: 999 },
    { url: "https://github.com/x", selected: false, pinned: false, lastAccessed: 50 },
    { url: "https://github.com/x", selected: false, pinned: false, lastAccessed: 300 },
    { url: "https://github.com/x", selected: false, pinned: false, lastAccessed: 10, isProtected: true },
  ];
  // For tal.oktaydev.com: index 1 is selected -> close 0 and 2
  // For kick.com/a: index 3 is pinned -> close 4
  // For github.com/x: index 7 is protected (kept), index 6 has highest lastAccessed among non-protected -> wait: protected has rank 1 > 0 so index 7 is kept, close 5 and 6!
  assert.deepEqual(findDuplicateIndices(tabs), [0, 2, 4, 5, 6]);
});

test("isNever matches domain and subdomains", () => {
  const list = ["mail.example.com", "github.com"];
  assert.equal(isNever("github.com", list), true);
  assert.equal(isNever("gist.github.com", list), true);
  assert.equal(isNever("notgithub.com", list), false);
  assert.equal(isNever("mail.example.com", list), true);
  assert.equal(isNever("example.com", list), false);
});

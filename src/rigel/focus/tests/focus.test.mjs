import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSite, parseSites, hostBlocked, fmt, blockPageUrl } from "../focus.mjs";

test("normalizeSite and parseSites clean URLs and deduplicate", () => {
  assert.equal(normalizeSite("https://www.Instagram.com/reels/123"), "instagram.com");
  assert.equal(normalizeSite("reddit.com:443/r/linux"), "reddit.com");
  assert.equal(normalizeSite("not a site!"), "");
  assert.deepEqual(parseSites("youtube.com, www.youtube.com; https://x.com/home\nreddit.com"), ["youtube.com", "x.com", "reddit.com"]);
});

test("hostBlocked matches root and subdomains only for http/https", () => {
  const sites = ["instagram.com", "x.com"];
  assert.equal(hostBlocked("https://instagram.com/p/1", sites), true);
  assert.equal(hostBlocked("https://www.instagram.com/", sites), true);
  assert.equal(hostBlocked("https://m.x.com/home", sites), true);
  assert.equal(hostBlocked("https://notx.com/", sites), false);
  assert.equal(hostBlocked("chrome://rigel/content/newtab/newtab.html", sites), false);
});

test("fmt and blockPageUrl format cleanly", () => {
  assert.equal(fmt(65_000), "01:05");
  assert.equal(fmt(3_661_000), "1:01:01");
  assert.ok(blockPageUrl("https://x.com/a?b=1").includes(encodeURIComponent("https://x.com/a?b=1")));
});

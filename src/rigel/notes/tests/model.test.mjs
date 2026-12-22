import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../model.mjs";

const note = (text, sources = []) => ({ id: "a", text, sources, created: 1, updated: 1 });

test("normalizeData: bozuk parçaları atar, geçerli notu korur", () => {
  assert.equal(M.normalizeData(null), null);
  assert.equal(M.normalizeData([]), null);
  assert.equal(M.normalizeData({ version: 1 }), null);
  const d = M.normalizeData({ version: 1, notebooks: {
    genel: { name: "x", notes: [{ id: "1", text: "a", created: 5, updated: 9, sources: [
      { url: "https://a.b/", title: "A" }, { url: "javascript:alert(1)" }, { url: "https://a.b/", title: "yine" }] }, { id: "2" }, null, { id: "1", text: "aynı kimlik" }] },
    "space:is": { name: "İş", notes: "bozuk" },
    "__proto__x": { notes: [] },
  } });
  assert.deepEqual(Object.keys(d.notebooks), ["genel", "space:is"]);
  assert.equal(d.notebooks.genel.name, "Genel");
  assert.equal(d.notebooks.genel.notes.length, 2);
  assert.deepEqual(d.notebooks.genel.notes[0].sources, [{ url: "https://a.b/", title: "A", at: 5 }]);
  assert.notEqual(d.notebooks.genel.notes[1].id, "1");
  assert.deepEqual(d.notebooks["space:is"], { name: "İş", notes: [] });
  assert.deepEqual(M.normalizeData(JSON.parse(JSON.stringify(d))), d, "gidiş dönüş aynı");
});

test("titleOf / snippetOf: işaretler ayıklanır", () => {
  const n = note("\n## Kıyı erozyonu\n- [ ] kaynak bul\n> alıntı\nson");
  assert.equal(M.titleOf(n), "Kıyı erozyonu");
  assert.equal(M.snippetOf(n), "kaynak bul alıntı son");
  assert.equal(M.titleOf(note("", [{ url: "https://a", title: "Sayfa" }])), "Sayfa");
  assert.equal(M.titleOf(note("")), "Boş not");
  assert.equal(M.titleOf(note("x".repeat(200))).length, 80);
});

const apply = (t, e) => t.slice(0, e.from) + e.insert + t.slice(e.to);

test("onay kutuları: sayma, çevirme, ekleme", () => {
  const t = "başlık\n- [ ] bir\n- [x] iki\n- düz";
  assert.deepEqual(M.checks(t), { done: 1, total: 2 });
  assert.equal(apply(t, M.toggleCheck(t, 15)), t.replace("[ ]", "[x]"));
  assert.equal(M.toggleCheck(t, 2), null);
  assert.equal(M.toggleCheck(t, 16, { inBox: true }), null);
  assert.ok(M.toggleCheck(t, 10, { inBox: true }));
  assert.equal(apply("a\nb", M.toggleBoxes("a\nb", 0, 3)), "- [ ] a\n- [ ] b");
  assert.equal(apply("- [ ] a\n- [x] b", M.toggleBoxes("- [ ] a\n- [x] b", 0, 14)), "a\nb");
  assert.equal(apply("", M.toggleBoxes("", 0, 0)), "- [ ] ");
  assert.equal(apply("- a", M.toggleBoxes("- a", 1, 1)), "- [ ] a");
});

test("continueList: sürdürür, boş maddede çıkar", () => {
  assert.equal(apply("- [x] a", M.continueList("- [x] a", 7)), "- [x] a\n- [ ] ");
  assert.equal(apply("  - a", M.continueList("  - a", 5)), "  - a\n  - ");
  assert.equal(apply("- a\n- [ ] ", M.continueList("- a\n- [ ] ", 10)), "- a\n");
  assert.equal(M.continueList("düz", 3), null);
  assert.equal(M.continueList("- a", 0), null);
});

test("quoteBlock / appendBlock", () => {
  assert.equal(M.quoteBlock(" bir \r\n\r\n\r\n\r\niki "), "> bir\n>\n> iki");
  assert.equal(M.quoteBlock("a", { title: "Sayfa" }), "> a\n— Sayfa");
  assert.equal(M.quoteBlock("  "), "");
  assert.equal(M.appendBlock("not\n\n\n", "> a"), "not\n\n> a\n");
  assert.equal(M.appendBlock("", "> a"), "> a\n");
});

test("addSource: yinelenen ve web dışı adres eklenmez", () => {
  const n = note("a");
  assert.equal(M.addSource(n, { url: "https://a.b/", title: " A " }, 50), true);
  assert.equal(M.addSource(n, { url: "https://a.b/", title: "A" }), false);
  assert.equal(M.addSource(n, { url: "about:config", title: "A" }), false);
  assert.equal(n.updated, 50);
  assert.equal(n.sources[0].title, "A");
});

test("noteMatches: Türkçe harf duyarsız, kaynaklarda da arar", () => {
  const n = note("Kıyı Işığı", [{ url: "https://ornek.com/x", title: "Çığ" }]);
  assert.ok(M.noteMatches(n, "KIYI isigi"));
  assert.ok(M.noteMatches(n, "cig ornek"));
  assert.ok(!M.noteMatches(n, "kıyı yok"));
});

test("Markdown: kaynaklar kaçışlı, defter başlıklı", () => {
  const n = note("Bir\nmetin", [{ url: "https://a.b/x_(y)", title: "A [1]" }]);
  assert.equal(M.noteMarkdown(n), "Bir\nmetin\n\n## Kaynaklar\n\n- [A \\[1\\]](https://a.b/x_%28y%29)\n");
  assert.match(M.notebookMarkdown("Genel", [n]), /^# Genel\n\n## Bir\n\nmetin\n\n### Kaynaklar/);
  assert.equal(M.fileName('a/b: "c"?'), "a b c.md");
  assert.equal(M.fileName("..."), "not.md");
});

test("addNote / findNote", () => {
  const d = M.emptyData();
  const n = M.addNote(d, M.spaceKey("is"), { name: "İş", text: "x" });
  assert.equal(M.findNote(d, n.id).key, "space:is");
  assert.equal(d.notebooks["space:is"].name, "İş");
  assert.equal(M.findNote(d, "yok"), null);
});

// Unit tests for the trip answer layout: nested markdown lists, the prompt's layout/halal/allergen rules, and the no-AI template.
import test from "node:test";
import assert from "node:assert/strict";
import { renderMd, toPlain } from "../public/md.js";
import { buildSystemPrompt, templateAnswer, tripLayout, allergenNames } from "../src/lib/answer.js";

const DAY = [
  "### Day 1: Heritage",
  "Old KL on foot",
  "**Stops**",
  "1. **Temple**: oldest temple",
  "   - Free · Pasar Seni LRT",
  "   - Remove shoes",
  "",
  "2. **Petaling Street**: street food",
  "   - Free",
  "**Meals**",
  "- **Lunch: Merchant's Lane**: cafe",
  "  - Halal not verified, ask the restaurant",
  "  - RM15–40",
].join("\n");

test("renderMd: a stop's details nest inside its numbered item", () => {
  const h = renderMd(DAY);
  assert.match(h, /<ol><li><strong>Temple<\/strong>: oldest temple<ul><li>Free · Pasar Seni LRT<\/li><li>Remove shoes<\/li><\/ul><\/li><li><strong>Petaling Street<\/strong>/);
  assert.equal((h.match(/<ol/g) || []).length, 1, "a blank line between stops does not start a new list (numbering would restart)");
  assert.match(h, /<ul><li><strong>Lunch: Merchant&#39;s Lane<\/strong>: cafe<ul><li>Halal not verified/);
  // balanced tags
  for (const tag of ["ol", "ul", "li"]) assert.equal((h.match(new RegExp(`<${tag}[ >]`, "g")) || []).length, (h.match(new RegExp(`</${tag}>`, "g")) || []).length, tag);
});

test("renderMd: numbering continues after an interruption, and starts again at 1 under a new heading", () => {
  assert.equal(renderMd("1. a\n\nnote\n\n2. b"), '<ol><li>a</li></ol><p>note</p><ol start="2"><li>b</li></ol>');
  assert.equal(renderMd("### Day 1\n1. a\n### Day 2\n1. b"), "<h4>Day 1</h4><ol><li>a</li></ol><h4>Day 2</h4><ol><li>b</li></ol>");
});

test("renderMd: an indented plain line continues the item above; a flush one ends the list", () => {
  assert.equal(renderMd("1. **A**\n   why it fits"), "<ol><li><strong>A</strong><br>why it fits</li></ol>");
  assert.equal(renderMd("- a\ntext"), "<ul><li>a</li></ul><p>text</p>");
});

test("renderMd: switching list type at the same depth closes the first list", () => {
  assert.equal(renderMd("1. a\n- b"), "<ol><li>a</li></ol><ul><li>b</li></ul>");
  assert.equal(renderMd("- a\n    - b\n- c"), "<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
});

test("renderMd: nested items are still escaped; the start number is digits only", () => {
  const h = renderMd('7. x\n   - <img src=x onerror=1> **"><b onclick=y>**');
  assert.ok(!h.includes("<img") && !h.includes("<b onclick"));
  assert.match(h, /^<ol start="7">/);
  assert.equal(renderMd("9999. x"), "<p>9999. x</p>", "very long numbers are not list items");
});

test("toPlain keeps numbers and indentation so a copied plan stays readable", () => {
  assert.equal(toPlain("1. **A**\n   * detail\n- b"), "1. A\n   - detail\n- b");
});

const q = (o = {}) => ({ language: "en", halal_required: false, avoid_allergens: [], vegetarian: false, intent: "trip", ...o });

test("prompt: the trip layout is given in the reply language with numbered stops and indented details", () => {
  for (const [lang, day, stops, lunch] of [["en", "### Day 1", "**Stops**", "Lunch"], ["ms", "### Hari 1", "**Tempat menarik**", "Makan tengah hari"], ["zh", "### 第1天", "**景点**", "午餐"]]) {
    const p = buildSystemPrompt(q({ language: lang }), []);
    assert.ok(p.includes(tripLayout(lang)), lang);
    assert.ok(p.includes(day) && p.includes(stops) && p.includes(lunch), lang);
    assert.match(p, /1\. \*\*<exact place name>\*\*/);
    assert.match(p, /\n {3}- <price> · <nearest transit>/);
    assert.match(p, /start again at 1/);
  }
});

test("prompt: halal in plain words, never on sights; codes are only given as a mapping", () => {
  const p = buildSystemPrompt(q(), []);
  assert.match(p, /muslim_owned = "Muslim-owned, not certified"/);
  assert.match(p, /unknown = "halal not verified, ask the restaurant"/);
  assert.match(p, /never the codes themselves/);
  assert.match(p, /never write a halal line for a sight/);
  assert.match(buildSystemPrompt(q({ language: "zh" }), []), /穆斯林经营，未获清真认证/);
});

test("prompt: allergen lines name only the user's allergens, in words; none when the user has none", () => {
  const none = buildSystemPrompt(q(), []);
  assert.match(none, /write no allergen lines/);
  const some = buildSystemPrompt(q({ language: "ms", avoid_allergens: ["tree_nut", "peanut"] }), []);
  assert.match(some, /The user avoids: kacang pokok, kacang tanah/);
  assert.match(some, /Never list allergens the user did not ask about/);
  assert.ok(!/No tree_nut/.test(some), "the example never shows a code");
  assert.deepEqual(allergenNames(["tree_nut", "unknown_thing"], "zh"), ["树坚果", "unknown thing"]);
});

test("prompt: no rule still asks for one line per stop", () => {
  const p = buildSystemPrompt(q(), [], null, { order: [] });
  assert.ok(!/one short line per stop/.test(p));
  assert.match(p, /in the trip plan layout/);
});

test("template (no AI): same layout, numbered stops, labelled meals with halal words", () => {
  const rest = { name: "Cafe A", city: "KL", halal_status: "muslim_owned", price_myr: [10, 20], transit: "KLCC LRT" };
  const out = templateAnswer(q(), { days: [{ day: 1, stops: [{ name: "Fort", hours: "9-5" }, { name: "Museum" }], meals: [rest, { ...rest, name: "Cafe B", halal_status: "unknown", transit: null }] }] });
  assert.match(out, /### Day 1\n\*\*Stops\*\*\n1\. \*\*Fort\*\*\n {3}- 9-5\n2\. \*\*Museum\*\*/);
  assert.match(out, /- \*\*Lunch: Cafe A\*\* \(KL\)\n {2}- Muslim-owned, not certified\n {2}- RM10–20 · KLCC LRT/);
  assert.match(out, /- \*\*Dinner: Cafe B\*\* \(KL\)\n {2}- halal not verified, ask the restaurant\n {2}- RM10–20/);
  assert.ok(!/muslim_owned|unknown"/.test(out));
  const h = renderMd(out);
  assert.match(h, /<ol><li><strong>Fort<\/strong><ul><li>9-5<\/li><\/ul><\/li><li><strong>Museum<\/strong><\/li><\/ol>/);
  const zh = templateAnswer(q({ language: "zh" }), { days: [{ day: 2, stops: [{ name: "X" }], meals: [] }] });
  assert.match(zh, /### 第2天\n\*\*景点\*\*\n1\. \*\*X\*\*/);
});

test("forModel: the model gets halal in words and no allergen list; nothing else changes", async () => {
  const { forModel } = await import("../src/lib/answer.js");
  const ctx = [{ day: 1, stops: [{ name: "Fort", categories: ["history"] }], meals: [{ name: "A", halal_status: "muslim_owned", allergens_present: ["egg", "fish"], price_myr: [5, 9] }, { name: "B", halal_status: "weird" }] }];
  const out = forModel(ctx, "zh");
  assert.deepEqual(out[0].meals[0], { name: "A", halal: "穆斯林经营，未获清真认证", price_myr: [5, 9] });
  assert.equal(out[0].meals[1].halal, "清真未核实，请向餐厅确认", "an unexpected code is treated as not verified");
  assert.deepEqual(out[0].stops, ctx[0].stops);
  assert.ok(!JSON.stringify(out).includes("halal_status") && !JSON.stringify(out).includes("allergens_present"));
  assert.equal(ctx[0].meals[0].halal_status, "muslim_owned", "the original data (used for the cards) is not changed");
});

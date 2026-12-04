// Never stop at "nothing found": loosen one non-safety filter at a time, then try a neighbouring state; safety filters never change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { relaxSearch, NEIGHBOURS, safetyOn, widenedLine } from "../src/lib/relax.js";
import { tr } from "../src/lib/i18n.js";
import { REGIONS } from "../public/regions.js";
import { buildSystemPrompt } from "../src/lib/answer.js";

const food = (n) => ({ items: Array.from({ length: n }, (_, i) => ({ id: "r" + i })) });
const SAFE = { halal_required: true, vegetarian: true, avoid_allergens: ["peanut"] };

test("steps are tried in order and stop at the first that finds something", async () => {
  const seen = [];
  const q = { intent: "food", region: "PLS", max_price_tier: 1, near_me: true, ...SAFE };
  const r = await relaxSearch(q, async (qq) => { seen.push(qq); return food(qq.near_me ? 0 : 2); });
  assert.deepEqual(r.relaxed.map((x) => x.what), ["price", "near_me"]);
  assert.equal(r.data.items.length, 2);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].max_price_tier, null);
});

test("safety filters are never loosened at any step, including in another state", async () => {
  const seen = [];
  const q = { intent: "food", region: "PLS", max_price_tier: 2, ...SAFE };
  await relaxSearch(q, async (qq) => { seen.push(qq); return food(0); });
  assert.ok(seen.length >= 2);
  for (const s of seen) { assert.equal(s.halal_required, true); assert.equal(s.vegetarian, true); assert.deepEqual(s.avoid_allergens, ["peanut"]); }
});

test("then the nearest neighbouring states, at most two; nothing found leaves the question unchanged", async () => {
  const regions = [];
  const q = { intent: "food", region: "KTN" };
  const r = await relaxSearch(q, async (qq) => { regions.push(qq.region); return food(0); });
  assert.deepEqual(regions, ["TRG", "PHG"]);
  assert.equal(r.data, null);
  assert.equal(r.q.region, "KTN");
  const ok = await relaxSearch({ intent: "food", region: "PLS" }, async (qq) => food(qq.region === "KDH" ? 3 : 0));
  assert.deepEqual(ok.relaxed, [{ what: "region", from: "PLS", to: "KDH" }]);
  assert.equal(ok.q.region, "KDH");
  assert.deepEqual(ok.q.relaxed, ok.relaxed); // carried on the question, so the search trace can show it
});

test("trips loosen the kind of place and car-free before changing state", async () => {
  const r = await relaxSearch({ intent: "trip", region: "PJY", categories: ["beach"], car_free: true }, async (qq) => ({ days: qq.car_free ? [] : [{ stops: [{}] }] }));
  assert.deepEqual(r.relaxed.map((x) => x.what), ["categories", "car_free"]);
});

test("neighbours: every state has some, they are real states, and Borneo never falls back to the peninsula", () => {
  for (const code of Object.keys(REGIONS)) {
    assert.ok(NEIGHBOURS[code]?.length, code);
    for (const n of NEIGHBOURS[code]) assert.ok(REGIONS[n] && n !== code, code + " -> " + n);
  }
  for (const code of ["SBH", "SWK", "LBN"]) for (const n of NEIGHBOURS[code]) assert.ok(["SBH", "SWK", "LBN"].includes(n), code + " -> " + n);
});

test("the widened sentence and the safety list, in each language", () => {
  const rel = [{ what: "price" }, { what: "region", from: "PLS", to: "KDH" }];
  assert.equal(widenedLine(rel, tr("en"), () => "Kedah"), "Nothing matched exactly, so I searched without the price limit and in nearby Kedah.");
  assert.equal(widenedLine(rel, tr("ms"), () => "Kedah"), "Tiada padanan tepat, jadi saya cari tanpa had harga dan di Kedah yang berdekatan.");
  assert.match(widenedLine(rel, tr("zh"), () => "Kedah"), /^没有完全符合的结果/);
  assert.equal(widenedLine([], tr("en")), "");
  assert.deepEqual(safetyOn({ language: "en", ...SAFE }), ["halal", "vegetarian", "no peanut"]);
  assert.deepEqual(safetyOn({ language: "ms", ...SAFE }, () => "kacang tanah"), ["halal", "vegetarian", "tiada kacang tanah"]);
  for (const l of ["en", "ms", "zh"]) { assert.ok(tr(l).no_results_safety.includes("{filters}")); assert.doesNotMatch(tr(l).no_results, /unverified|belum disahkan|未验证/); }
});

test("the answer prompt tells the model where the places really are, without the sentence to copy", () => {
  const q = { intent: "food", language: "ms", region: "KDH", avoid_allergens: [], widened: "Tiada padanan tepat, jadi saya cari di Kedah yang berdekatan.", widened_en: "Nothing matched exactly, so I searched in nearby Kedah.", widened_where: { from: "Perlis", to: "Kedah" } };
  const p = buildSystemPrompt(q, []);
  assert.match(p, /WIDENED SEARCH/);
  assert.match(p, /NOT in Perlis/);
  assert.doesNotMatch(p, /Tiada padanan tepat/);
  assert.doesNotMatch(buildSystemPrompt({ intent: "food", language: "en", region: "KDH", avoid_allergens: [] }, []), /WIDENED/);
});

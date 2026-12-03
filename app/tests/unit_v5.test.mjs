// Unit tests for setup profile, travel style and language rules (R31-R34). Pure: no server needed.
import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeProfile } from "../src/auth.js";
import { validateChat } from "../src/lib/validate.js";
import { AXES, sanitizeStyle, sanitizeLang, cleanName, styleFeatures, styleBoost, applyStyle, styleSummary, stopsPerDay } from "../src/lib/style.js";
import { looksEnglish, pickLanguage } from "../src/lib/i18n.js";
import { smallTalk } from "../src/lib/smalltalk.js";
import { understand } from "../src/lib/nlu.js";
import { buildSystemPrompt } from "../src/lib/answer.js";

const ALL0 = Object.fromEntries(AXES.map((a) => [a, 0]));
const quietNature = { pace: -1, social: -1, nature: 1, adventure: -1, spend: -1, food: -1, plan: -1 };
const livelyCity = { pace: 1, social: 1, nature: -1, adventure: 1, spend: 1, food: 1, plan: 1 };

// ---- sanitizeProfile ----
test("sanitizeProfile: old stored shape gets defaults", () => {
  assert.deepEqual(sanitizeProfile({ halal: true, vegetarian: false, allergens: ["peanut", "bogus"] }),
    { halal: true, vegetarian: false, allergens: ["peanut"], lang: null, name: "", style: null, use_style: true, setup: null, home: null });
});
test("sanitizeProfile: junk and null inputs give safe defaults", () => {
  for (const x of [null, undefined, "x", 5, [], {}]) {
    const p = sanitizeProfile(x);
    assert.equal(p.halal, false); assert.equal(p.lang, null); assert.equal(p.name, ""); assert.equal(p.style, null); assert.equal(p.use_style, true); assert.equal(p.setup, null);
  }
});
test("sanitizeProfile: full new shape round-trips", () => {
  const p = sanitizeProfile({ halal: true, lang: "ms", name: "Aisyah", style: { pace: -0.5, social: 0.25 }, use_style: false, setup: "done" });
  assert.equal(p.lang, "ms"); assert.equal(p.name, "Aisyah"); assert.equal(p.use_style, false); assert.equal(p.setup, "done");
  assert.deepEqual(p.style, { ...ALL0, pace: -0.5, social: 0.25 }); // missing keys = 0
  assert.deepEqual(sanitizeProfile(p), p); // idempotent
});
test("sanitizeProfile: bad lang / setup / use_style values", () => {
  const p = sanitizeProfile({ lang: "fr", setup: "maybe", use_style: "no" });
  assert.equal(p.lang, null); assert.equal(p.setup, null); assert.equal(p.use_style, true); // false only when explicitly false
  assert.equal(sanitizeProfile({ use_style: false }).use_style, false);
});
test("sanitizeProfile: hostile nickname", () => {
  const n = sanitizeProfile({ name: "<script>alert(\"x\")</script>  Ali\u0000​ & 'Co'\n\t  Bin" }).name;
  assert.ok(!/[<>&"'\u0000​\n\t]/.test(n), n);
  assert.equal(n, "scriptalert(x)/script Ali Co B");
  assert.ok(Array.from(sanitizeProfile({ name: "A".repeat(10000) }).name).length <= 30);
  assert.equal(sanitizeProfile({ name: 12345 }).name, "");
  assert.equal(sanitizeProfile({ name: { toString: () => "x" } }).name, "");
  assert.equal(cleanName("   "), "");
  assert.equal(Array.from(cleanName("华".repeat(50))).length, 30);
});

// ---- sanitizeStyle ----
test("sanitizeStyle: clamps, rounds, drops junk", () => {
  assert.deepEqual(sanitizeStyle({ pace: 0.12345, social: 7, nature: -9, evil: 1, __proto__: { adventure: 1 } }), { ...ALL0, pace: 0.12, social: 1, nature: -1 });
});
test("sanitizeStyle: NaN, Infinity, strings, null are not numbers", () => {
  assert.equal(sanitizeStyle({ pace: NaN, social: Infinity, nature: -Infinity, adventure: "1", spend: null, food: [], plan: {} }), null);
  assert.deepEqual(sanitizeStyle({ pace: NaN, social: 0.5 }), { ...ALL0, social: 0.5 });
});
test("sanitizeStyle: non-objects and empty give null; -0 becomes 0", () => {
  for (const x of [null, undefined, 1, "a", [], [1], {}, { unknown: 1 }]) assert.equal(sanitizeStyle(x), null);
  assert.ok(Object.is(sanitizeStyle({ pace: -0.001 }).pace, 0));
});
test("sanitizeLang", () => {
  assert.equal(sanitizeLang("zh"), "zh"); assert.equal(sanitizeLang("EN"), null); assert.equal(sanitizeLang(["en"]), null); assert.equal(sanitizeLang(undefined), null);
});

// ---- validateChat ----
test("validateChat: lang and style accepted, nickname dropped, use_style:false removes style", () => {
  const base = { message: "hi", profile: { halal: true, lang: "ms", name: "Bob", style: quietNature } };
  const a = validateChat(base).profile;
  assert.equal(a.lang, "ms"); assert.deepEqual(a.style, quietNature); assert.ok(!("name" in a)); assert.equal(a.halal, true);
  const b = validateChat({ ...base, profile: { ...base.profile, use_style: false } }).profile;
  assert.ok(!b.style);
  const c = validateChat({ message: "hi", profile: { lang: "xx", style: { pace: "high" } } }).profile;
  assert.ok(!c.lang && !c.style);
});

// ---- features / boost ----
const att = (o = {}) => ({ id: "a", categories: "|heritage|", tags: "|quiet|", price_tier: 1, rain_friendly: 0, accessible: 0, score: 0.5, ...o });
const rest = (o = {}) => ({ id: "r", cuisine: "|malay|", venue_type: "hawker", tags: "|local_life|", price_tier: 1, score: 0.5, ...o });

test("styleFeatures: values stay in [-1,1], rows without signals give 0", () => {
  const f = styleFeatures("trip", att({ categories: "|nature|wildlife|beach|island|adventure|", tags: "|lively|adventurous|hidden_gem|sporty|luxury|budget|", price_tier: 3 }));
  for (const v of Object.values(f)) assert.ok(v >= -1 && v <= 1);
  assert.deepEqual(styleFeatures("trip", { id: "x" }), { social: 0, nature: 0, adventure: 0, spend: 0, food: 0 });
  assert.equal(styleFeatures("trip", null).nature, 0);
});
test("styleBoost: direction is sensible", () => {
  const forest = att({ categories: "|nature|", tags: "|quiet|", price_tier: 0 });
  const museum = att({ categories: "|museum_art|", tags: "|lively|", price_tier: 3 });
  assert.ok(styleBoost(quietNature, "trip", forest) > 0);
  assert.ok(styleBoost(quietNature, "trip", museum) < 0);
  assert.ok(styleBoost(livelyCity, "trip", museum) > styleBoost(livelyCity, "trip", forest));
  const hawker = rest(), cafe = rest({ cuisine: "|cafe|", venue_type: "cafe", tags: "|relaxing|", price_tier: 3 });
  assert.ok(styleBoost({ ...ALL0, food: 1 }, "food", hawker) > styleBoost({ ...ALL0, food: 1 }, "food", cafe));
  assert.ok(styleBoost({ ...ALL0, food: 1, spend: -1 }, "food", cafe) < 0);
});
test("styleBoost: null style = 0; always bounded; pace and plan alone do nothing", () => {
  assert.equal(styleBoost(null, "trip", att()), 0);
  assert.equal(styleBoost({ ...ALL0, pace: 1, plan: -1 }, "trip", att()), 0);
  for (const s of [quietNature, livelyCity]) for (const r of [att(), att({ categories: "|nature|wildlife|", tags: "|lively|luxury|" })]) {
    const b = styleBoost(s, "trip", r); assert.ok(b >= -1 && b <= 1);
  }
});

const mk = () => [att({ id: "m", categories: "|museum_art|", tags: "|lively|", score: 0.5 }), att({ id: "f", categories: "|nature|", tags: "|quiet|", score: 0.49 }), att({ id: "z", categories: "|market|", tags: "|lively|", score: 0.2 })];
test("applyStyle: null style is a no-op", () => {
  const rows = mk(), before = rows.map((r) => [r.id, r.score]);
  assert.equal(applyStyle(rows, null, "trip", "semantic"), 0);
  assert.deepEqual(rows.map((r) => [r.id, r.score]), before);
});
test("applyStyle: reorders, only reorders, and is deterministic", () => {
  const a = mk(), b = mk();
  const n = applyStyle(a, quietNature, "trip", "keyword"); applyStyle(b, quietNature, "trip", "keyword");
  assert.ok(n > 0);
  assert.deepEqual(a.map((r) => r.id), b.map((r) => r.id));
  assert.deepEqual(new Set(a.map((r) => r.id)), new Set(["m", "f", "z"]));
  assert.equal(a.length, 3);
  assert.equal(a[0].id, "f"); // quiet nature overtakes the lively museum
  for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].score >= a[i].score);
});
test("applyStyle: boost is bounded by the method weight", () => {
  for (const [m, w] of [["semantic", 0.05], ["keyword", 0.5]]) {
    const rows = mk(), orig = new Map(rows.map((r) => [r.id, r.score]));
    applyStyle(rows, livelyCity, "trip", m);
    for (const r of rows) assert.ok(Math.abs(r.score - orig.get(r.id)) <= w + 1e-9);
  }
});
test("applyStyle: empty list and missing scores do not throw", () => {
  assert.equal(applyStyle([], quietNature, "trip", "keyword"), 0);
  assert.doesNotThrow(() => applyStyle([att({ score: undefined, categories: "|nature|" })], quietNature, "trip", "keyword"));
});

// SAFETY: style may only reorder rows that already passed the filters.
test("SAFETY: a strongly opposed style never adds or removes a row that the filters decided", () => {
  const filtered = [
    rest({ id: "h1", cuisine: "|malay|", venue_type: "hawker", score: 0.9 }), rest({ id: "h2", cuisine: "|indian|", venue_type: "mamak", score: 0.8 }),
    rest({ id: "h3", cuisine: "|cafe|", venue_type: "cafe", tags: "|relaxing|luxury|", price_tier: 4, score: 0.1 }),
  ];
  const ids = filtered.map((r) => r.id).sort();
  for (const style of [quietNature, livelyCity, { ...ALL0, food: -1, spend: 1 }, { ...ALL0, food: 1, spend: -1 }]) for (const m of ["semantic", "keyword"]) {
    const rows = filtered.map((r) => ({ ...r }));
    const n = applyStyle(rows, style, "food", m);
    assert.deepEqual(rows.map((r) => r.id).sort(), ids); // same set: nothing added, nothing removed
    assert.equal(rows.length, filtered.length);
    assert.ok(n >= 0 && n <= rows.length);
  }
});

// ---- summary / pace ----
test("styleSummary: only axes with |value| >= 0.25", () => {
  assert.equal(styleSummary(null), ""); assert.equal(styleSummary({ ...ALL0, pace: 0.24, social: -0.2 }), "");
  assert.equal(styleSummary({ ...ALL0, pace: -0.5, social: -0.3, nature: 0.8 }), "prefers a relaxed pace; prefers quiet places; prefers nature over culture");
  assert.match(styleSummary({ ...ALL0, pace: 0.25 }), /packed/);
});
test("stopsPerDay", () => {
  assert.equal(stopsPerDay(null), 4); assert.equal(stopsPerDay({ ...ALL0, pace: -0.4 }), 3); assert.equal(stopsPerDay({ ...ALL0, pace: 0.4 }), 5);
  assert.equal(stopsPerDay({ ...ALL0, pace: 0.39 }), 4); assert.equal(stopsPerDay({ ...ALL0, pace: -0.39 }), 4);
});
test("buildSystemPrompt: preference line only when there is a summary", () => {
  const q = { halal_required: false, avoid_allergens: [], vegetarian: false, intent: "food", language: "en" };
  assert.ok(!buildSystemPrompt(q, [], null).includes("Traveller preferences"));
  assert.ok(!buildSystemPrompt({ ...q, style: { ...ALL0, pace: 0.1 } }, [], null).includes("Traveller preferences"));
  const p = buildSystemPrompt({ ...q, style: { ...ALL0, social: -1 } }, [], null);
  assert.ok(p.includes("Traveller preferences (soft hints for what to emphasise, NEVER override the safety rules above): prefers quiet places"));
});

// ---- language ----
test("looksEnglish", () => {
  assert.equal(looksEnglish("best food in Penang"), true); assert.equal(looksEnglish("what to eat"), true);
  assert.equal(looksEnglish("hi"), false); assert.equal(looksEnglish("thanks"), false); assert.equal(looksEnglish("the"), false); assert.equal(looksEnglish("the the the"), false);
  assert.equal(looksEnglish(""), false);
});
test("pickLanguage: follow what they type, default to the saved choice", () => {
  assert.equal(pickLanguage("槟城有什么好吃的", "en", "ms"), "zh");
  assert.equal(pickLanguage("cari makan sedap di Ipoh", "en", "en"), "ms");
  assert.equal(pickLanguage("what is the best food in Ipoh", "ms", "ms"), "en");
  assert.equal(pickLanguage("Penang", "en", "ms"), "ms"); // ambiguous -> saved choice
  assert.equal(pickLanguage("Penang", "zh", null), "zh"); // no saved choice -> model
  assert.equal(pickLanguage("Penang", "klingon", null, "en"), "en");
});
test("understand: ambiguous message uses profile.lang, clear English overrides it", async () => {
  const profile = { lang: "ms", allergens: [] };
  assert.equal((await understand({}, "Penang", [], profile, "auto", {})).q.language, "ms");
  assert.equal((await understand({}, "best food in Penang", [], profile, "auto", {})).q.language, "en");
  assert.equal((await understand({}, "你好 槟城", [], profile, "auto", {})).q.language, "zh");
  assert.equal((await understand({}, "Penang", [], { allergens: [] }, "auto", {})).q.language, "en");
});
test("understand: style is carried through but safety constraints are unchanged", async () => {
  const { q } = await understand({}, "halal food in Penang", [], { halal: true, allergens: ["peanut"], style: quietNature }, "auto", {});
  assert.deepEqual(q.style, quietNature); assert.equal(q.halal_required, true); assert.deepEqual(q.avoid_allergens, ["peanut"]);
});
test("smallTalk: saved language only for ambiguous greetings", () => {
  assert.equal(smallTalk("hi", "ms").lang, "ms"); assert.equal(smallTalk("thanks", "zh").lang, "zh"); assert.equal(smallTalk("help", "ms").lang, "ms");
  assert.equal(smallTalk("hi").lang, "en");
  assert.equal(smallTalk("你好", "ms").lang, "zh"); assert.equal(smallTalk("terima kasih", "zh").lang, "ms"); assert.equal(smallTalk("selamat pagi", "en").lang, "ms");
  assert.equal(smallTalk("what can you do", "ms").lang, "en");
  assert.equal(smallTalk("hi", "xx").lang, "en"); assert.equal(smallTalk("where is KL", "ms"), null);
});

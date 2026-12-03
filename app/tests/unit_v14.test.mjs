// Unit tests for the "Show the waiter" allergy card text (public/waiter-text.js). This text is safety text: complete, fixed, never built from user input.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { WT, WAITER_LANGS, REVIEWED, DEFAULT_WAITER_LANG, cardNeeds, hasNeeds, buildCard } from "../public/waiter-text.js";

const ALLERGENS = ["peanut", "shellfish", "fish", "egg", "dairy", "gluten", "soy", "tree_nut", "sesame"]; // the profile's list (public/app.js)
const KEYS = ["title", "allergic", "often", "severe", "halal", "veg", "ask", "answer", "yes", "no", "unsure", "thanks"];

test("every staff language has every sentence and every allergen, none empty", () => {
  assert.deepEqual(WAITER_LANGS.map((l) => l.code).sort(), Object.keys(WT).sort());
  for (const [lang, w] of Object.entries(WT)) {
    for (const k of KEYS) assert.ok(typeof w[k] === "string" && w[k].trim().length > 0, `${lang}.${k}`);
    assert.deepEqual(Object.keys(w.allergens).sort(), [...ALLERGENS].sort(), `${lang} allergens`);
    for (const [a, v] of Object.entries(w.allergens)) {
      assert.ok(Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "string" && x.trim()), `${lang}.${a}`);
    }
  }
});

test("the allergen list matches the app's profile list exactly", () => {
  const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  const m = app.match(/const ALLERGENS = (\[[^\]]+\])/);
  assert.ok(m, "ALLERGENS in app.js");
  assert.deepEqual(JSON.parse(m[1]), ALLERGENS);
});

test("Chinese sentences are in Chinese and Malay sentences are not (a mix-up is caught)", () => {
  const cjk = /[一-鿿]/;
  for (const k of ["title", "allergic", "severe", "halal", "veg", "ask"]) {
    assert.ok(cjk.test(WT.zh[k]), "zh." + k);
    assert.ok(!cjk.test(WT.ms[k]), "ms." + k);
  }
  for (const a of ALLERGENS) { assert.ok(cjk.test(WT.zh.allergens[a][0]), "zh " + a); assert.ok(!cjk.test(WT.ms.allergens[a][0]), "ms " + a); }
});

test("cardNeeds keeps only known allergens, never raw or duplicate codes", () => {
  const n = cardNeeds({ halal: 1, vegetarian: 0, allergens: ["peanut", "peanut", "<b>x</b>", "toString", "sesame"] });
  assert.deepEqual(n, { halal: true, vegetarian: false, allergens: ["peanut", "sesame"] });
  assert.deepEqual(cardNeeds(null), { halal: false, vegetarian: false, allergens: [] });
  assert.deepEqual(cardNeeds({ allergens: "peanut" }).allergens, []);
  assert.equal(hasNeeds(cardNeeds({})), false);
  assert.equal(hasNeeds(cardNeeds({ vegetarian: true })), true);
});

test("buildCard shows only what the profile asks for", () => {
  const c = buildCard({ allergens: ["peanut"] }, "ms");
  assert.equal(c.lang, "ms");
  assert.equal(c.allergens.length, 1);
  assert.equal(c.allergens[0].name, WT.ms.allergens.peanut[0]);
  assert.ok(c.allergens[0].often.startsWith(WT.ms.often));
  assert.equal(c.severe, WT.ms.severe);
  assert.equal(c.halal, null); assert.equal(c.veg, null);
  const h = buildCard({ halal: true }, "zh");
  assert.equal(h.allergic, null); assert.equal(h.severe, null); assert.equal(h.allergens.length, 0);
  assert.equal(h.halal, WT.zh.halal);
  assert.deepEqual(h.buttons, { yes: "有", no: "没有", unsure: "不确定" });
});

test("English is the default staff language and the first choice; an unknown language falls back to it, never to an empty card", () => {
  assert.equal(DEFAULT_WAITER_LANG, "en");
  assert.equal(WAITER_LANGS[0].code, "en");
  const c = buildCard({ allergens: ["egg"] }, "xx");
  assert.equal(c.lang, "en");
  assert.equal(c.title, WT.en.title);
  for (const k of ["title", "allergic", "severe", "halal", "veg", "ask"]) assert.ok(!/[一-鿿]/.test(WT.en[k]), "en." + k);
});

test("no sentence contains template holes or HTML", () => {
  for (const w of Object.values(WT)) {
    for (const k of KEYS) assert.ok(!/[{}<>]/.test(w[k]), k);
    for (const v of Object.values(w.allergens)) for (const x of v) assert.ok(!/[{}<>]/.test(x), x);
  }
});

// Release gate, reported as a to-do (not a failure) until a native speaker has checked every sentence of each language.
for (const l of WAITER_LANGS) {
  test(`staff text in ${l.label} has been checked by a native speaker`, { todo: REVIEWED[l.code] ? false : "set REVIEWED." + l.code + " in public/waiter-text.js after the check" }, () => {
    assert.ok(REVIEWED[l.code]);
  });
}

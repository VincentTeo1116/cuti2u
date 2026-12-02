// R32: travel-style quiz logic (pure functions, no browser).
import test from "node:test";
import assert from "node:assert/strict";
import { BANK } from "../public/quiz-bank.js";
import { AXES, AXIS_KEYS, mulberry32, pickQuestions, scoreAnswers, poles, headline, hasStyle } from "../public/quizcore.js";

test("bank: 20 well-formed questions, every axis covered, places and food both present", () => {
  assert.equal(BANK.length, 20);
  assert.equal(new Set(BANK.map((q) => q.id)).size, 20);
  for (const ax of AXIS_KEYS) assert.ok(BANK.filter((q) => q.axis === ax).length >= 2, ax);
  for (const q of BANK) {
    assert.ok(AXES[q.axis], q.id);
    assert.ok(q.kind === "place" || q.kind === "food", q.id);
    assert.equal(q.opts.length, 2);
    assert.deepEqual(q.opts.map((x) => x.v).sort(), [-1, 1], q.id);
    assert.ok(q.q.length > 5 && q.opts.every((x) => x.text.length > 2));
  }
  assert.ok(BANK.filter((q) => q.kind === "food").length >= 5 && BANK.filter((q) => q.kind === "place").length >= 5);
});

test("pickQuestions: always 8 unique questions, every axis asked, at least 2 food and 3 place (500 seeds)", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const p = pickQuestions(BANK, 8, mulberry32(seed));
    assert.equal(p.length, 8);
    assert.equal(new Set(p.map((q) => q.id)).size, 8);
    assert.equal(new Set(p.map((q) => q.axis)).size, AXIS_KEYS.length, "seed " + seed);
    const food = p.filter((q) => q.kind === "food").length;
    assert.ok(food >= 2 && 8 - food >= 3, `seed ${seed}: food ${food}`);
  }
});

test("pickQuestions: 10 works, same seed repeats, different seeds differ", () => {
  assert.equal(pickQuestions(BANK, 10, mulberry32(7)).length, 10);
  const a = pickQuestions(BANK, 8, mulberry32(42)).map((q) => q.id).join();
  assert.equal(a, pickQuestions(BANK, 8, mulberry32(42)).map((q) => q.id).join());
  const sets = new Set(Array.from({ length: 30 }, (_, i) => pickQuestions(BANK, 8, mulberry32(100 + i)).map((q) => q.id).sort().join()));
  assert.ok(sets.size > 10, "questions should vary between users");
  assert.equal(pickQuestions(BANK, 3, mulberry32(1)).length, AXIS_KEYS.length, "never fewer than one per axis");
});

test("scoreAnswers: shrinkage, 'either' lowers the score, bad input ignored", () => {
  const z = scoreAnswers(BANK, {});
  assert.ok(AXIS_KEYS.every((ax) => z.style[ax] === 0 && z.asked[ax] === 0));
  assert.equal(scoreAnswers(BANK, { n1: 1 }).style.nature, 0.5);
  assert.equal(scoreAnswers(BANK, { n1: -1 }).style.nature, -0.5);
  assert.equal(scoreAnswers(BANK, { n1: 1, n2: 1 }).style.nature, 0.67);
  assert.equal(scoreAnswers(BANK, { n1: 1, n2: -1 }).style.nature, 0);
  assert.equal(scoreAnswers(BANK, { n1: 1, n2: 0 }).style.nature, 0.33);
  const bad = scoreAnswers(BANK, { n1: 5, n2: "x", n3: NaN, nope: 1, s1: 1 });
  assert.equal(bad.style.nature, 0);
  assert.equal(bad.style.social, 0.5);
  const all = Object.fromEntries(BANK.map((q) => [q.id, 1]));
  for (const v of Object.values(scoreAnswers(BANK, all).style)) assert.ok(v >= -1 && v <= 1);
});

test("poles and headline: strongest first, weak ignored, neutral fallback", () => {
  const p = poles({ pace: -0.5, social: 0.2, nature: 0.8, adventure: 0, spend: -0.3, food: 0, plan: 0 });
  assert.deepEqual(p.map((x) => x.axis), ["nature", "pace", "spend"]);
  assert.equal(p[0].label, "Nature lover");
  assert.equal(p[1].label, "Slow traveller");
  assert.deepEqual(headline({ nature: 0.8, pace: -0.5, spend: -0.3 }), ["Nature lover", "Slow traveller"]);
  assert.deepEqual(headline({ nature: 0.1 }), ["Easygoing explorer"]);
  assert.deepEqual(headline(null), ["Easygoing explorer"]);
  assert.deepEqual(poles(null), []);
  assert.equal(hasStyle(null), false);
  assert.equal(hasStyle({ pace: 0 }), false);
  assert.equal(hasStyle({ pace: -0.2 }), true);
});

test("every axis has all four English labels (used by the result screen and sliders)", () => {
  for (const [ax, d] of Object.entries(AXES)) for (const k of ["neg", "pos", "left", "right"]) assert.ok(typeof d[k] === "string" && d[k].length > 2, ax + "." + k);
});

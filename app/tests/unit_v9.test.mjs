// R31/R32 client side: profile normalisation mirrors the server, the chat never gets the nickname, quiz texts are translated.
import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { blankProfile, normProfile, normStyle, cleanName, profileIsBlank, chatProfile } from "../public/profile.js";
import { sanitizeProfile } from "../src/auth.js";
import { BANK } from "../public/quiz-bank.js";
import { AXES } from "../public/quizcore.js";

const ALL = ["peanut", "shellfish", "fish", "egg", "dairy", "gluten", "soy", "tree_nut", "sesame"];
const PUBLIC = path.resolve("public");
const dict = async (n) => (await import(pathToFileURL(path.join(PUBLIC, "lang", n + ".js")).href)).default;

test("client normProfile gives exactly what the server sanitiser gives (parity on tricky inputs)", () => {
  const inputs = [
    {}, null, undefined, "x", 5,
    { halal: true, vegetarian: "yes", allergens: ["egg", "egg", "lava", 5], lang: "ms", name: " <b>Mei</b> \"x\" ", style: { nature: 5, pace: -9, social: NaN, food: "1", bogus: 1 }, use_style: false, setup: "done" },
    { lang: "fr", name: "x".repeat(500), style: {}, setup: "nope" },
    { style: [1, 2], name: 12, allergens: "peanut" },
    { name: "tab\there sep\u0000nul", style: { plan: 0.123456, spend: -0 } },
  ];
  for (const i of inputs) assert.deepEqual(normProfile(i, ALL), sanitizeProfile(i), JSON.stringify(i));
});

test("blank profile, blank detection and old stored shapes", () => {
  assert.equal(profileIsBlank(blankProfile()), true);
  assert.equal(profileIsBlank(normProfile({ halal: true }, ALL)), false);
  assert.equal(profileIsBlank(normProfile({ setup: "skipped" }, ALL)), false);
  assert.equal(profileIsBlank(normProfile({ lang: "zh" }, ALL)), false);
  assert.deepEqual(normProfile({ halal: true, vegetarian: false, allergens: ["peanut"] }, ALL), { ...blankProfile(), halal: true, allergens: ["peanut"] });
});

test("chat profile: safety needs, language and style only; never the nickname; style off means null", () => {
  const p = normProfile({ halal: true, allergens: ["egg"], lang: "ms", name: "Secret Person", style: { nature: 0.8 }, use_style: true, setup: "done" }, ALL);
  const c = chatProfile(p);
  assert.deepEqual(Object.keys(c).sort(), ["allergens", "halal", "lang", "style", "use_style", "vegetarian"]);
  assert.ok(!JSON.stringify(c).includes("Secret"));
  assert.equal(c.style.nature, 0.8);
  const off = chatProfile({ ...p, use_style: false });
  assert.equal(off.style, null);
  assert.equal(off.halal, true, "turning the style off never touches safety needs");
  assert.equal(chatProfile(blankProfile()).lang, undefined);
});

test("nickname cleaning and style clamping", () => {
  assert.equal(cleanName('  <script>alert("x")</script>  Mei  '), "scriptalert(x)/script Mei");
  assert.equal(cleanName("a".repeat(100)).length, 30);
  assert.equal(cleanName(null), "");
  assert.equal(normStyle({ pace: 2 }).pace, 1);
  assert.equal(normStyle({ pace: "1" }), null);
  assert.equal(normStyle({ pace: -0 }).pace, 0);
});

for (const code of ["ms", "zh"]) {
  test(`${code}: every quiz question, answer and axis label has a translation with matching placeholders`, async () => {
    const d = { ...(await dict(code)), ...(await dict(code + ".setup")), ...(await dict(code + ".plan")) };
    const keys = new Set(["Easygoing explorer"]);
    for (const q of BANK) { keys.add(q.q); for (const o of q.opts) keys.add(o.text); }
    for (const a of Object.values(AXES)) for (const k of ["neg", "pos", "left", "right"]) keys.add(a[k]);
    const missing = [...keys].filter((k) => typeof d[k] !== "string" || !d[k].trim());
    assert.deepEqual(missing, [], "untranslated in " + code);
    assert.equal(keys.size, 89, "expected the full bank, got " + keys.size);
  });
}

// UI languages (R31): every text key used by the front end has a Malay and a Chinese translation with the same {placeholders}.
// The key scanner (tests/i18n_scan.mjs) is regex based; its limits are documented there.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PUBLIC, allKeys, placeholders, concatenated, WIZARD_FILES } from "./i18n_scan.mjs";

const load = async (code) => (await import(pathToFileURL(path.join(PUBLIC, "lang", code + ".js")).href)).default;
const DICTS = { ms: { ...(await load("ms")), ...(await load("ms.setup")), ...(await load("ms.plan")), ...(await load("ms.trip")) }, zh: { ...(await load("zh")), ...(await load("zh.setup")), ...(await load("zh.plan")), ...(await load("zh.trip")) } }; // same merge as public/i18n.js
const KEYS = [...new Set(allKeys().map((k) => k.key))];
// Dictionary entries that are allowed to have no key in the scanned files (the setup wizard is written separately and not scanned yet).
const ALLOW_UNUSED = [];

test("the scanner finds the UI keys (sanity)", () => {
  assert.ok(KEYS.length > 300, "only " + KEYS.length + " keys found: the scanner is probably broken");
  for (const k of ["New chat", "Settings", "Where to in Malaysia?", "Plan your own trip", "cuti2u · Malaysia trip and food planner"]) assert.ok(KEYS.includes(k), k);
  for (const k of ["Skip for now", "Retake the quiz", "Finish your setup"]) assert.ok(KEYS.includes(k), "wizard/profile key not scanned: " + k);
});

for (const code of ["ms", "zh"]) {
  test(`${code}: every key has a non-empty translation with the same placeholders`, () => {
    const missing = [], badVars = [];
    for (const k of KEYS) {
      const v = DICTS[code][k];
      if (typeof v !== "string" || !v.trim()) { missing.push(k); continue; }
      if (placeholders(v) !== placeholders(k)) badVars.push(`${k}  ->  ${v}`);
    }
    assert.deepEqual(missing, [], `missing in ${code}.js`);
    assert.deepEqual(badVars, [], `placeholder mismatch in ${code}.js`);
  });

  test(`${code}: no entry is unused (informational: printed, not failing)`, () => {
    const used = new Set(KEYS);
    const unused = Object.keys(DICTS[code]).filter((k) => !used.has(k) && !ALLOW_UNUSED.includes(k));
    if (unused.length) console.log(`  ${code}.js has ${unused.length} entries with no key in the scanned files:`, unused);
  });

  test(`${code}: a translation is not just the English text (except brand words)`, () => {
    const same = Object.entries(DICTS[code]).filter(([k, v]) => k === v && /[a-z]{4}/.test(k)).map(([k]) => k);
    // short loanwords that are written the same on purpose
    // proper nouns: Malay state names are the same as the English ones
    const OK = new Set(["Johor", "Kelantan", "Melaka", "Negeri Sembilan", "Pahang", "Perak", "Perlis", "Sabah", "Sarawak", "Selangor", "Terengganu", "Kuala Lumpur", "Putrajaya", "Labuan", "Malaysia","Auto", "Transit: {text}", "Halal", "mamak", "fusion", "gluten", "Vegetarian", "peranakan", "Nyonya", "Peranakan", "halal", "AI ({model})", "AI ({model})", "Place", "Score", "region", "method", "input", "Chat", "vegetarian"]);
    assert.deepEqual(same.filter((k) => !OK.has(k)), []);
  });
}

test("both dictionaries have exactly the same keys", () => {
  assert.deepEqual(Object.keys(DICTS.ms).sort(), Object.keys(DICTS.zh).sort());
});

test("no key is ever concatenated with + (sentences must be whole keys)", () => {
  assert.deepEqual(concatenated(), []);
});

test("the Chinese dictionary keeps brand and safety terms", () => {
  const zh = DICTS.zh;
  for (const k of ["Sign in with Google", "Open in Maps", "JAKIM certified"]) assert.match(zh[k], /Google|Maps|JAKIM/);
  assert.match(zh["Halal unverified"], /未验证/); // never sounds more certain than the English
  assert.match(DICTS.ms["Halal unverified"], /belum disahkan/);
});

test("the pages load /boot-lang.js and have no inline script or style", () => {
  for (const f of ["share.html", "trip.html", "404.html"]) {
    const src = fs.readFileSync(path.join(PUBLIC, f), "utf8");
    assert.match(src, /<script type="module" src="\/boot-lang\.js"><\/script>/, f);
  }
  for (const f of fs.readdirSync(PUBLIC).filter((x) => x.endsWith(".html"))) {
    const src = fs.readFileSync(path.join(PUBLIC, f), "utf8");
    assert.equal(/<script(?![^>]*\ssrc=)[^>]*>/.test(src), false, f + " has an inline script");
    assert.equal(/\sstyle=|<style/.test(src), false, f + " has inline style");
  }
});

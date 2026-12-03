// Bahasa rojak, second round (src/lib/voice/slang_rojak.js): Manglish patterns, Hokkien/Cantonese loans, Malay street slang and
// Tamil/mamak words are found in a transcript and explained from the checked list in English, Malay and Chinese.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GLOSSARY, findGlossary, lookupTerm, entryText } from "../src/lib/voice/slang.js";
import { ROJAK } from "../src/lib/voice/slang_rojak.js";

const ids = (t) => findGlossary(t).map((h) => h.entry.id);

test("the list grew, every entry has all three languages, and no id or form is used twice", () => {
  assert.ok(ROJAK.length >= 70);
  assert.ok(GLOSSARY.length >= 110);
  const seenId = new Set(), seenForm = new Set();
  for (const e of GLOSSARY) {
    assert.ok(!seenId.has(e.id), e.id); seenId.add(e.id);
    for (const f of e.forms) { const k = f.toLowerCase(); assert.ok(!seenForm.has(k), f); seenForm.add(k); }
    for (const k of ["lit", "mean", "use"]) for (const l of ["en", "ms", "zh"]) assert.ok(e[k][l], `${e.id}.${k}.${l}`);
  }
});

test("rojak sentences are recognised", () => {
  assert.deepEqual(ids("Walao eh, jam so jialat, can or not send me to KLCC?").filter((i) => ["walao", "jialat", "can_or_not", "send"].includes(i)), ["walao", "jialat", "can_or_not", "send"]);
  assert.ok(ids("Boss, got or not? Aiyo sold out liao wor").includes("got_or_not"));
  assert.ok(ids("Tambi, takpe lah, makan angin je").includes("makan_angin"));
  assert.ok(ids("Eh leng zai, off the aircond please").includes("on_off"));
  assert.ok(ids("你今天好靓仔").includes("leng_zai")); // Chinese forms match inside a sentence
  assert.deepEqual(ids("annual report"), []); // "anne" / "ah" only as whole words
});

test("a longer form wins when the model lists it", () => {
  assert.equal(lookupTerm("got or not").id, "got_or_not");
  assert.equal(lookupTerm("makan angin").id, "makan_angin");
  assert.equal(entryText(lookupTerm("takpe"), "zh").meaning.includes("没关系"), true);
});

test("ordinary words are never shown unless the model lists them", () => {
  for (const id of ["one", "what", "got", "best", "member", "dah", "kan", "ke", "ah", "tolong"]) assert.equal(GLOSSARY.find((e) => e.id === id).auto, false, id);
});

test("a term the model wrote as an id (also_can) is still found", () => {
  assert.equal(lookupTerm("also_can").id, "also_can");
  assert.equal(lookupTerm("send").id, "send");
  assert.equal(lookupTerm("gila").id, "gila");
});

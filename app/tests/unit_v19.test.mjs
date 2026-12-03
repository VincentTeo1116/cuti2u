// Food and phrase dictionary (public/lexicon.js): finds the local words in a request, longest first; the checker asks the user to look
// again when the Malay does not use the dictionary word; the Speak prompt carries only the entries the request mentions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEXICON, findLexicon, usesWord } from "../public/lexicon.js";
import { sanitizeIntent, evaluate } from "../public/speakcheck.js";
import { buildSpeakMessages } from "../src/lib/voice/speak.js";
import { ASR_PROMPT } from "../src/lib/voice/asr.js";

const found = (t) => Object.fromEntries(findLexicon(t).map((h) => [h.form, h.entry.ms]));
const item = (src, ms, qty = null, mods = []) => ({ src, ms, qty, mods });
const run = (src, raw, malay) => { const intent = sanitizeIntent(raw, src); return { intent, ...evaluate(src, intent, malay) }; };

test("every entry is well formed, and no Chinese form belongs to two entries", () => {
  const seen = new Map();
  for (const e of LEXICON) {
    assert.ok(e.ms && Array.isArray(e.alt) && Array.isArray(e.zh) && Array.isArray(e.en) && e.cat, JSON.stringify(e));
    for (const z of e.zh) { assert.ok(!seen.has(z), `${z}: ${seen.get(z)} and ${e.ms}`); seen.set(z, e.ms); }
  }
  assert.ok(LEXICON.length >= 200);
});

test("the agreed words: 烧肉 = siew york, 云吞面 = mee wan tan, 卤蛋 = telur kicap, 走青 = tak nak sayur, 干捞 = kering", () => {
  const f = found("两盘烧肉饭，一碗云吞面干捞走青，加卤蛋");
  assert.equal(f["烧肉"], "siew york");
  assert.equal(f["云吞面"], "mee wan tan");
  assert.equal(f["卤蛋"], "telur kicap");
  assert.equal(f["走青"], "tak nak sayur");
  assert.equal(f["干捞"], "kering");
  assert.equal(f["面"], undefined); // 面 is inside 云吞面, not a second dish
  const siewYork = LEXICON.find((e) => e.ms === "siew york");
  for (const v of ["siew york", "siew yuk", "siu yuk", "siew yoke"]) assert.ok(usesWord(`Dua nasi ${v}`, siewYork), v);
});

test("rojak, kopitiam and taxi words in any of the three languages", () => {
  assert.equal(found("two kopi O kosong peng")["kopi o kosong"], "kopi O kosong");
  assert.equal(found("一杯冰美禄")["冰美禄"], "Milo ais");
  assert.equal(found("左转然后在正门停")["左转"], "belok kiri");
  assert.equal(found("boss, tapau satu")["tapau"], "bungkus");
  assert.equal(found("masalah")["lah"], undefined); // Latin forms only as whole words
});

test("the checker asks to look again when a dictionary dish is written another way, and accepts the variants", () => {
  const src = "我要两盘烧肉饭";
  assert.equal(run(src, { items: [item("两盘烧肉饭", "Dua pinggan nasi siew york", 2)] }, "Dua pinggan nasi siew york.").status, "ok");
  assert.equal(run(src, { items: [item("两盘烧肉饭", "Dua pinggan nasi siu yuk", 2)] }, "Dua pinggan nasi siu yuk.").status, "ok");
  const r = run("云吞面和卤蛋", { items: [item("云吞面和卤蛋", "Mee wan tan dan telur rebus")] }, "Mee wan tan dan telur rebus.");
  assert.equal(r.status, "review");
  assert.ok(r.issues.some((i) => i.code === "item_word" && i.value === "卤蛋 (telur kicap)"));
  assert.equal(run("一杯冰美禄", { items: [item("一杯冰美禄", "satu ais Milo", 1)] }, "Satu ais Milo.").status, "ok"); // word order may differ
});

test("the Speak prompt carries only the words the request mentions; the speech hint stays short", () => {
  const sys = buildSpeakMessages("我要两盘烧肉饭，酱油", "natural", "zh", "food")[0].content;
  assert.match(sys, /烧肉 → siew york/);
  assert.match(sys, /酱油 → kicap/);
  assert.doesNotMatch(sys, /belok kiri/);
  assert.match(ASR_PROMPT, /siew york/);
  assert.ok(ASR_PROMPT.length < 700);
});

test("false locks found by the 3 Dec dictionary stress run are gone", () => {
  // 半公斤 is a quantity carried by the item, not a missing "half" qualifier
  const half = run("半公斤的鸡，酱油", { items: [item("半公斤的鸡", "setengah kilo ayam"), item("酱油", "kicap")] }, "Setengah kilo ayam, kicap.");
  assert.equal(half.status, "ok");
  // "tak pedas" says "not spicy"; 猪肠粉 (chee cheong fun) is not pork
  const ccf = run("一碗猪肠粉，炒粿条不要辣", { items: [item("一碗猪肠粉", "Satu mangkuk chee cheong fun", 1), item("炒粿条不要辣", "char kuey teow tak pedas", null, [{ attr: "spicy", level: "none", ms: "tak pedas" }])] }, "Satu mangkuk chee cheong fun, char kuey teow tak pedas.");
  assert.equal(ccf.status, "ok");
  // a qty of 1 the tourist never said is not demanded
  const roti = run("roti telur two, teh tarik kurang manis", { items: [item("roti telur two", "Roti telur dua", 2), item("teh tarik kurang manis", "teh tarik kurang manis", 1, [{ attr: "sugar", level: "less", ms: "kurang manis" }])] }, "Roti telur dua, teh tarik kurang manis.");
  assert.equal(roti.intent.items[1].qty, null);
  assert.equal(roti.status, "ok");
});

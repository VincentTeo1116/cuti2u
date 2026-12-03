// Speak for me checks (public/speakcheck.js): the model's intent is grounded in what the tourist typed, so an invented price, takeaway,
// direction, qualifier, quantity, copied example or off-topic question never becomes something the Malay "must" say; and Malay that adds
// a price or takeaway, changes pork to another meat, or is not Malay at all is locked. Cases come from real model output (3 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeIntent, evaluate } from "../public/speakcheck.js";

const run = (src, raw, malay) => { const intent = sanitizeIntent(raw, src); return { intent, ...evaluate(src, intent, malay) }; };
const codes = (r) => r.issues.map((i) => i.code + (i.value ? ":" + i.value : ""));
const item = (src, ms, qty = null, mods = []) => ({ src, ms, qty, mods });

test("an invented price is dropped; Malay that adds a price is locked; a real price is kept and checked", () => {
  const raw = { items: [item("Two teh tarik", "Dua teh tarik", 2)], price: { amount: 0, currency: "MYR", ms: "RM0" } };
  assert.equal(run("Two teh tarik please", raw, "Dua teh tarik.").status, "ok");
  assert.deepEqual(codes(run("Two teh tarik please", raw, "Dua teh tarik, RM0.")), ["added_price:RM0"]);
  const priced = { ...raw, price: { amount: 12.5, ms: "RM12.50" } };
  assert.equal(run("Two teh tarik for RM12.50", priced, "Dua teh tarik, RM12.50.").status, "ok"); // RM12 is not a name like KLCC
  assert.equal(run("Two teh tarik for RM12.50", priced, "Dua teh tarik.").status, "mismatch");
});

test("takeaway, directions and qualifiers only when the tourist said them", () => {
  const r = run("Two teh tarik please", { items: [item("Two teh tarik", "Dua teh tarik", 2)], takeaway: true }, "Dua teh tarik, tapau.");
  assert.equal(r.intent.takeaway, null);
  assert.deepEqual(codes(r), ["added_takeaway"]);
  assert.equal(run("One nasi lemak, takeaway", { items: [item("One nasi lemak", "Satu nasi lemak", 1)], takeaway: true }, "Satu nasi lemak, tapau.").status, "ok");
  assert.deepEqual(run("Take me to KLCC", { destination: { src: "KLCC", ms: "KLCC" }, directions: ["straight", "uturn"] }, "Bawa saya ke KLCC.").intent.directions, []);
  assert.deepEqual(run("Turn left then go straight", { directions: ["left", "straight"] }, "Belok kiri, lepas tu terus.").intent.directions, ["left", "straight"]);
  const zh = run("我要一杯冰美禄，少糖，打包", { items: [item("一杯冰美禄", "satu ais Milo", 1, [{ attr: "sugar", level: "less", ms: "kurang manis" }, { attr: "ice", level: "more", ms: "ais" }])], takeaway: true }, "Satu ais Milo, kurang manis, tapau.");
  assert.equal(zh.status, "ok");
  assert.deepEqual(zh.intent.items[0].mods.map((m) => m.level), ["less", "normal"]);
});

test("copied examples, invented quantities, duplicate lines and off-topic drink questions are dropped", () => {
  const sat = run("给我来六串沙爹鸡，RM15可以吗？", { items: [item("六串沙爹鸡", "Enam cucuk sate ayam", 6)], destination: { src: "KLCC", ms: "KLCC" }, datetime: { src: "3 pm", ms: "pukul 3 petang" }, price: { amount: 15, ms: "RM15" }, ambiguous: ["是奶茶还是普通茶？"] }, "Enam cucuk sate ayam, RM15 boleh?");
  assert.equal(sat.status, "ok");
  assert.equal(sat.intent.destination, null);
  assert.equal(sat.intent.datetime, null);
  assert.deepEqual(sat.intent.ambiguous, []);
  assert.equal(run("I want 1.5kg of prawns", { items: [item("1.5kg of prawns", "1.5kg udang", 2)] }, "Saya nak 1.5kg udang.").intent.items[0].qty, null);
  const q = "请问哪里有好吃的？我想要吃饭，有没有推荐的";
  const dup = run(q, { items: [item("请问哪里有好吃的？", "Sini ada makanan sedap ke?"), item("我想要吃饭，有没有推荐的", "Saya nak makan, ada cadangan tak?")], other: [{ src: "请问哪里有好吃的？", ms: "x" }], ambiguous: ["tea", "coffee"] }, "Sini ada makanan sedap ke? Saya nak makan, ada cadangan tak?");
  assert.deepEqual(dup.intent.other, []);
  assert.deepEqual(dup.intent.ambiguous, []);
  assert.deepEqual(run("Two teh tarik", { items: [item("Two teh tarik", "Dua teh tarik", 2)], ambiguous: ["Hot or iced tea?"] }, "Dua teh tarik.").intent.ambiguous, ["Hot or iced tea?"]);
});

test("pork stays pork, steamed is not boiled, and Chinese text is never accepted as Malay", () => {
  assert.deepEqual(codes(run("我要两盘烧肉饭", { items: [item("两盘烧肉饭", "Dua pinggan nasi ayam bakar", 2)] }, "Dua pinggan nasi ayam bakar.")), ["pork_changed"]);
  assert.equal(run("我要两盘烧肉饭", { items: [item("两盘烧肉饭", "Dua pinggan nasi siu yuk", 2)] }, "Dua pinggan nasi siu yuk.").status, "ok");
  assert.deepEqual(codes(run("Steam the prawns", { items: [item("prawns", "udang")] }, "Udang rebus.")), ["item_word:steam (kukus)"]);
  assert.ok(codes(run("红色的不要，要黑色", { items: [item("黑色", "要黑色")] }, "红色的不要，要黑色")).includes("not_malay"));
});

test("fewer false locks: a part not copied word for word, or one 'tak nak' for two different things, asks to check instead", () => {
  const wonton = run("三碗云吞面，一碗走青", { items: [item("三碗云吞面", "Tiga mangkuk mee wan tan", 3), item("一碗走青", "Satu mangkuk mee wan tan tanpa sayur", 1, [{ attr: "vegetables", level: "none", ms: "tanpa sayur" }])] }, "Tiga mangkuk mee wan tan, satu tanpa sayur.");
  assert.equal(wonton.status, "review");
  const hainan = run("海南鸡饭，不要鸡胸", { items: [item("海南鸡饭", "nasi ayam Hainan", 1)], negations: [{ src: "不要鸡胸", ms: "tak nak dada ayam" }] }, "Satu nasi ayam Hainan, nak kaki ayam.");
  assert.equal(hainan.status, "mismatch"); // "dada" (breast) is really missing
  const satay = run("沙爹，黄瓜洋葱不要", { items: [item("沙爹", "sate", null, [{ attr: "cucumber", level: "none", ms: "tak nak timun" }, { attr: "onion", level: "none", ms: "tak nak bawang merah" }])] }, "Sate, timun dan bawang merah tak nak.");
  assert.equal(satay.status, "review");
  const milo = run("two iced milo less sugar", { items: [item("iced milo", "Milo ais", 1, [{ attr: "sugar", level: "less", ms: "kurang manis" }]), item("iced milo", "Milo ais", 1, [{ attr: "sugar", level: "less", ms: "kurang manis" }])] }, "Dua Milo ais kurang manis.");
  assert.ok(milo.issues.some((i) => i.code === "missing_level" && i.sev === "mismatch")); // the same "kurang manis" twice cannot be shared
});

test("a Chinese quantity with a measure word that the Malay drops is locked (四串牛 = 4 beef satay)", () => {
  const src = "给我来六串沙爹鸡，四串牛，RM15可以吗？";
  const dropped = run(src, { items: [item("六串沙爹鸡", "Enam batang sate ayam", 6)], price: { amount: 15, ms: "RM15" } }, "Enam batang sate ayam, RM15 boleh tak?");
  assert.ok(dropped.issues.some((i) => i.code === "missing_number" && i.value === "4" && i.sev === "mismatch"));
  const kept = run(src, { items: [item("六串沙爹鸡", "Enam batang sate ayam", 6), item("四串牛", "empat batang sate lembu", 4)], price: { amount: 15, ms: "RM15" } }, "Enam batang sate ayam, empat batang sate lembu, RM15 boleh tak?");
  assert.equal(kept.status, "ok");
  assert.equal(run("饭多一点", { items: [item("饭", "nasi", null, [{ attr: "rice", level: "more", ms: "nasi lebih" }])] }, "Nasi lebih sikit.").issues.some((i) => i.code === "missing_number"), false); // 一点 is "a bit"
});

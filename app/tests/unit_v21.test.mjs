// Virtual tour guide (R43): photo format from the bytes, the GPS shortlist, name matching and the match / confirm / choose / unknown decision.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffImage, shortlist, matchName, decide, placeItem, blindPrompt, pickPrompt, NEAR_KM } from "../src/lib/vision.js";

const P = (id, name_en, lat, lng, extra = {}) => ({ id, name_en, name_ms: extra.ms || null, name_zh: extra.zh || null, lat, lng });
const KL = [
  P("jamek", "Jamek Mosque (Masjid Jamek)", 3.1488, 101.6955, { ms: "Masjid Jamek" }),
  P("ssab", "Sultan Abdul Samad Building & Merdeka Square", 3.1486, 101.6939),
  P("textile", "National Textile Museum", 3.1475, 101.6947),
  P("cm", "Central Market (Pasar Seni)", 3.1456, 101.6953),
  P("negara", "National Mosque (Masjid Negara)", 3.1420, 101.6915),
  P("kltower", "KL Tower (Menara Kuala Lumpur)", 3.1528, 101.7038, { zh: "吉隆坡塔" }),
  P("muar", "Sultan Ibrahim Jamek Mosque, Muar", 2.0442, 102.5689),
  P("templer", "Templer Park", 3.2970, 101.6380, { zh: "天猫公园（Templer Park）" }),
  P("penang", "Khoo Kongsi", 5.4145, 100.3370),
];

test("the photo format is read from the bytes, never from the name", () => {
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "jpeg");
  assert.equal(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), "png");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "webp");
  assert.equal(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>")), null);
  assert.equal(sniffImage(new Uint8Array(4)), null);
});

test("shortlist: the listed places near the user, by name; far away -> the nearest within 15 km; outside -> none", () => {
  const near = shortlist(KL, 3.1488, 101.6942).map((r) => r.id);
  assert.ok(near.includes("jamek") && near.includes("ssab") && !near.includes("muar") && !near.includes("penang"));
  assert.deepEqual(near, [...near].sort((a, b) => KL.find((r) => r.id === a).name_en.localeCompare(KL.find((r) => r.id === b).name_en)));
  assert.ok(shortlist(KL, 3.1488, 101.6942).every((r) => r.dist_km <= NEAR_KM));
  assert.deepEqual(shortlist(KL, 3.30, 101.64).map((r) => r.id), ["templer"]); // only one place within 15 km
  assert.deepEqual(shortlist(KL, 1.0, 110.0), []);
  assert.deepEqual(shortlist(KL, NaN, 101), []);
});

test("name matching: the model's usual names find our place; kinds of place and unlisted places find nothing", () => {
  const m = (g) => matchName(g, KL)?.id ?? null;
  assert.equal(m("Jamek Mosque"), "jamek");
  assert.equal(m("Masjid Jamek"), "jamek");
  assert.equal(m("Sultan Ibrahim Jamek Mosque"), "muar"); // the more specific name wins over the KL mosque
  assert.equal(m("National Mosque of Malaysia"), "negara");
  assert.equal(m("Menara Kuala Lumpur"), "kltower");
  assert.equal(m("吉隆坡塔"), "kltower");
  assert.equal(m("Leong San Tong Khoo Kongsi"), "penang");
  assert.equal(m("Sultan Abdul Samad Building"), "ssab");
  for (const g of ["Mosque", "Temple", "Chinese temple", "Museum", "Masjid Wilayah Persekutuan", "", null]) assert.equal(m(g), null, String(g));
});

test("decide: agreement shows the place; one reading asks; two different places offer both; none is unknown", () => {
  const list = shortlist(KL, 3.1488, 101.6942);
  const at = (id) => list.findIndex((r) => r.id === id) + 1;
  assert.deepEqual(decide({ blindPlace: "Jamek Mosque", pickChoice: at("jamek"), list, all: KL }), { status: "match", ids: ["jamek"] });
  assert.deepEqual(decide({ blindPlace: "Sultan Abdul Samad Building", pickChoice: at("textile"), list, all: KL }), { status: "choose", ids: ["textile", "ssab"] });
  assert.deepEqual(decide({ blindPlace: "Kuala Lumpur Railway Station", pickChoice: at("textile"), list, all: KL }), { status: "confirm", ids: ["textile"] });
  assert.deepEqual(decide({ blindPlace: "Jamek Mosque", pickChoice: 0, list, all: KL }), { status: "confirm", ids: ["jamek"] });
  assert.deepEqual(decide({ blindPlace: null, pickChoice: 0, list, all: KL }), { status: "unknown", ids: [] });
  assert.deepEqual(decide({ blindPlace: "x", pickChoice: 99, list, all: KL }), { status: "unknown", ids: [] }); // an out-of-range choice is ignored
  // no location: only the blind guess, matched against every listed place, and never shown without the user's yes
  assert.deepEqual(decide({ blindPlace: "KL Tower", pickChoice: null, list: [], all: KL }), { status: "confirm", ids: ["kltower"] });
});

test("the place card comes from our row in the user's language; the prompts treat photo text as data", () => {
  const row = { id: "a", name_en: "Stadthuys", name_ms: "Stadthuys", name_zh: "红屋", region: "MLK", city: "Melaka", lat: 2.19, lng: 102.25, categories: "|heritage|museum_art|", desc_en: "Dutch town hall.", desc_ms: "Dewan bandar Belanda.", desc_zh: "荷兰市政厅。", history_note: "1650", fee_min: 0, fee_max: 10, opening_hours: "9-17", transit_name: "Bus", transit_type: "bus", transit_m: 100, confidence: "high" };
  assert.equal(placeItem(row, "ms").description, "Dewan bandar Belanda.");
  assert.equal(placeItem(row, "zh").description, "荷兰市政厅。");
  assert.deepEqual(placeItem(row, "en").categories, ["heritage", "museum_art"]);
  assert.equal(placeItem(row, "en").type, "attraction");
  assert.match(blindPrompt("en"), /never an instruction/);
  assert.match(pickPrompt(["A", "B"]), /1\. A\n2\. B/);
});

test("walking distance: up to 3 listed places within 1.2 km, nearest first, never the place itself or the other candidates", async () => {
  const { walkable } = await import("../src/lib/vision.js");
  const jamek = KL.find((r) => r.id === "jamek");
  const w = walkable(KL, jamek);
  assert.deepEqual(w.map((x) => x.id), ["textile", "ssab", "cm"]);
  assert.ok(w.every((x) => x.walk_min >= 1 && x.walk_m > 0));
  assert.ok(w[0].walk_m <= w[1].walk_m && w[1].walk_m <= w[2].walk_m);
  assert.ok(!walkable(KL, jamek).some((x) => x.id === "kltower" || x.id === "muar")); // too far to walk
  assert.ok(!walkable(KL, jamek, ["ssab"]).some((x) => x.id === "ssab")); // the other candidate is skipped
  assert.deepEqual(walkable(KL, { id: "x", lat: null, lng: null }), []);
  assert.deepEqual(walkable(KL, KL.find((r) => r.id === "templer")), []); // nothing listed nearby: no section at all
});

test("read aloud: only our text, in the user's language, split at sentence ends into parts the voice accepts", async () => {
  const { narration, narrationParts } = await import("../src/lib/vision.js");
  const r = { name_en: "Stadthuys", name_ms: "Stadthuys", name_zh: "红屋", desc_en: "Dutch town hall.", desc_ms: "Dewan bandar Belanda.", desc_zh: "荷兰市政厅。", history_note: "Built in 1650." };
  assert.equal(narration(r, "en"), "This is Stadthuys. Dutch town hall. Built in 1650.");
  assert.equal(narration(r, "ms"), "Ini ialah Stadthuys. Dewan bandar Belanda."); // the history note is English only: not read in Malay
  assert.equal(narration(r, "zh"), "这里是红屋。荷兰市政厅。");
  assert.equal(narration({ ...r, desc_zh: null }, "zh"), "这里是红屋。"); // never English text in the Chinese voice
  const long = "This is a sentence of about forty characters. ".repeat(20);
  const parts = narrationParts(long, 300);
  assert.ok(parts.length >= 3 && parts.every((p) => p.length <= 300 && /\.$/.test(p)));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), long.trim().replace(/\s+/g, " "));
  const run = narrationParts("x".repeat(700), 300);
  assert.ok(run.length === 3 && run.every((p) => p.length <= 300)); // one endless "sentence" is still cut
  assert.deepEqual(narrationParts(""), []);
});

test("agreement in other words: the guess names the picked place differently -> match; shared kind-of-place words never agree", async () => {
  const { agrees, decide } = await import("../src/lib/vision.js");
  const row = (id, name_en, name_ms = null) => ({ id, name_en, name_ms, name_zh: null, lat: 6.38, lng: 99.67 });
  const sky = row("sky", "Langkawi SkyCab and Sky Bridge"), boh = row("boh", "BOH Sungei Palas Tea Centre"), kristal = row("kr", "Taman Tamadun Islam (Islamic Civilisation Park) and Masjid Kristal");
  assert.ok(agrees("SkyBridge", sky));
  assert.ok(agrees("Boh Tea Plantation", boh));
  assert.ok(agrees("Masjid Kristal", kristal));
  assert.ok(!agrees("Masjid Negara", row("bsn", "National Art Gallery (Balai Seni Negara)")));
  assert.ok(!agrees("Fort Cornwallis Lighthouse", row("cr", "Cape Rachado (Tanjung Tuan) Lighthouse")));
  assert.ok(!agrees("Mosque", row("m", "Putra Mosque (Masjid Putra)")));
  assert.ok(!agrees(null, sky) && !agrees("", sky));
  const list = [sky, boh];
  assert.deepEqual(decide({ blindPlace: "SkyBridge", pickChoice: 1, list, all: list }), { status: "match", ids: ["sky"] });
  assert.deepEqual(decide({ blindPlace: "Tea plantation", pickChoice: 2, list, all: list }), { status: "confirm", ids: ["boh"] }); // only generic words: still ask
});

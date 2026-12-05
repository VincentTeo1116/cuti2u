// Car-free trips: phrase detection in three languages, transit-first narrowing, how-to-get-there labels, answer prompt rules, date words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { saysCarFree, carFreeRows, carFreeBoost, access, HUBS, GETTING_THERE } from "../src/lib/carfree.js";
import { heuristic } from "../src/lib/nlu.js";
import { buildSystemPrompt } from "../src/lib/answer.js";
import { hav } from "../src/lib/retrieve.js";
import { parseWhen } from "../public/when.js";
import { REGIONS } from "../public/regions.js";

test("no car is recognised in Malay, English and Chinese", () => {
  for (const s of [
    "esok saya nak pergi kelantan tapi saya tak nak bawa kereta bolehkah you buat satu trip plan bagi I?",
    "pergi Kelantan tanpa kereta", "saya tak drive, nak ke Melaka", "takde kereta, nak jalan Penang", "naik bas ke Melaka", "naik kereta api ke Gua Musang", "guna pengangkutan awam di KL",
    "3 days in Penang without a car", "I don't drive, plan Melaka", "we have no car", "car-free weekend in KL", "by train to Ipoh", "using public transport in Kuching",
    "我不开车，想去槟城玩两天", "没车怎么玩吉隆坡", "坐火车去怡保", "搭巴士去马六甲", "公共交通去马六甲",
  ]) assert.equal(saysCarFree(s), true, s);
});

test("having or using a car, a car park, or a train word alone is not 'no car'", () => {
  for (const s of ["plan 2 days KL", "saya naik kereta ke Ipoh", "tiada kereta api ke sana", "car park near KLCC", "I have a car", "rent a car in Langkawi", "开车去金马伦", "Kota Bharu food"]) assert.equal(saysCarFree(s), false, s);
});

test("the rule-based reading carries car_free", () => {
  assert.equal(heuristic("2 hari di Kelantan, tak nak bawa kereta").car_free, true);
  assert.equal(heuristic("2 days in Kelantan").car_free, false);
});

const KB = HUBS.KTN.at;
const row = (id, m, lat = KB[0], lng = KB[1], name = "Bus stop") => ({ id, transit_name: m == null ? null : name, transit_type: m == null ? null : "Bus", transit_m: m, lat, lng });

test("access: walk within 1.5 km of a stop, short ride within 5 km, otherwise Grab", () => {
  assert.deepEqual(access(row("a", 600)), { kind: "walk", stop: "Bus stop", type: "Bus", m: 600 });
  assert.equal(access(row("b", 3000)).kind, "short_ride");
  assert.equal(access(row("c", 10000)).kind, "grab");
  assert.equal(access(row("d", null)).kind, "grab");
  assert.equal(access({ ...row("e", 200), transit_type: "None" }).kind, "grab");
});

test("Kelantan-like data: far places and places far from Kota Bharu are left out of a short car-free trip", () => {
  const rows = [row("kb1", 300), row("kb2", 600), row("kb3", 500), row("kb4", 800), row("tumpat", 3000, 6.198, 102.171), row("pcb", 10000, 6.19, 102.27), row("gm", 1500, 4.88, 101.97)];
  const r = carFreeRows(rows, { region: "KTN", days: 1, want: 4, dist: hav });
  assert.deepEqual(r.rows.map((x) => x.id), ["kb1", "kb2", "kb3", "kb4", "tumpat"]);
  assert.equal(r.no_data, false);
  assert.equal(r.notes.length, 2);
  // a longer trip keeps Gua Musang (reachable by train) but still drops the place 10 km from any stop
  assert.deepEqual(carFreeRows(rows, { region: "KTN", days: 4, want: 12, dist: hav }).rows.map((x) => x.id), ["kb1", "kb2", "kb3", "kb4", "tumpat", "gm"]);
});

test("filters are skipped when too few places would be left, and a named place is always kept", () => {
  const few = [row("a", 300), row("b", 20000), row("c", null), row("d", 9000)];
  assert.equal(carFreeRows(few, { region: "KTN", days: 1, dist: hav }).rows.length, 4);
  const rows = [row("kb1", 300), row("kb2", 600), row("kb3", 500), row("kb4", 800), row("pcb", 10000, 6.19, 102.27)];
  assert.ok(carFreeRows(rows, { region: "KTN", days: 1, pinIds: ["pcb"], dist: hav }).rows.some((x) => x.id === "pcb"));
});

test("a state with no transport data is flagged, never emptied", () => {
  const rows = [row("j1", null, 1.46, 103.76), row("j2", null, 1.5, 103.7), row("j3", null, 1.45, 103.75), row("j4", null, 1.47, 103.77)];
  const r = carFreeRows(rows, { region: "JHR", days: 2, dist: hav });
  assert.equal(r.no_data, true);
  assert.equal(r.rows.length, 4);
});

test("the boost puts walkable stops first among equally relevant places", () => {
  const rows = [row("far", null), row("ride", 3000), row("walk", 400)].map((r) => ({ ...r, score: 0.5 }));
  carFreeBoost(rows, "semantic");
  assert.deepEqual(rows.map((r) => r.id), ["walk", "ride", "far"]);
});

test("every state has a getting-there tip with no prices or times, and hubs are real states", () => {
  for (const code of Object.keys(REGIONS)) {
    assert.ok(GETTING_THERE[code], code);
    assert.doesNotMatch(GETTING_THERE[code], /RM\s?\d|\d+\s?(min|hour|hr|jam)|\d{1,2}[:.]\d{2}/i, code);
    assert.ok(code in HUBS, code);
  }
});

test("the answer prompt asks for access lines and the tip only on car-free trips", () => {
  const base = { intent: "trip", language: "ms", region: "KTN", avoid_allergens: [], days: 1 };
  const p = buildSystemPrompt({ ...base, car_free: true }, []);
  assert.match(p, /NO CAR/);
  assert.match(p, /Kota Bharu \(Sultan Ismail Petra Airport\)/);
  assert.match(p, /Never invent bus numbers/);
  assert.doesNotMatch(buildSystemPrompt(base, []), /NO CAR|getting_there/);
  assert.match(buildSystemPrompt({ ...base, region: "JHR", car_free: true, car_free_no_data: true }, []), /no public transport details/);
});

test("date words: esok / tomorrow / 明天, lusa, this weekend", () => {
  const today = "2026-12-04"; // a Friday
  for (const s of ["esok saya nak pergi kelantan", "tomorrow in Penang", "明天去槟城"]) assert.equal(parseWhen(s, today).start, "2026-12-05", s);
  assert.equal(parseWhen("lusa ke Melaka", today).start, "2026-12-06");
  assert.deepEqual([parseWhen("hujung minggu ini di KL", today).start, parseWhen("hujung minggu ini di KL", today).end], ["2026-12-05", "2026-12-06"]);
});

test("an OpenStreetMap bus stop named after a landmark is called a bus stop", () => {
  assert.equal(access({ transit_name: "Restoran Kapitan", transit_type: "Bus stop", transit_m: 200 }).stop, "Restoran Kapitan bus stop");
  assert.equal(access({ transit_name: "Stesen Bas Kota Bharu", transit_type: "Bus stop", transit_m: 150 }).stop, "Stesen Bas Kota Bharu");
  assert.equal(access({ transit_name: "Masjid Jamek", transit_type: "LRT", transit_m: 100 }).stop, "Masjid Jamek");
});

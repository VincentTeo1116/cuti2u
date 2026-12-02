// R36 trip planner logic: validation, ordering between gateways, day allocation, map data integrity.
import test from "node:test";
import assert from "node:assert/strict";
import { validatePlan, orderStates, allocateDays, planSentence, todayMY, dayNumber, addDays, LIMITS } from "../public/plan.js";
import { REGIONS, REGION_CODES } from "../public/regions.js";
import { GATEWAYS, GATEWAY } from "../public/gateways.js";
import { PATHS, DRAW_ORDER, VIEWBOX } from "../public/map-my.js";
import { REGIONS as NLU_REGIONS } from "../src/lib/nlu.js";
import { pathToFileURL } from "node:url";
import path from "node:path";

const today = "2026-12-02";
const ok = (raw) => { const v = validatePlan(raw, { today }); assert.equal(v.ok, true, JSON.stringify(v.errors)); return v.plan; };
const codes = (raw) => validatePlan(raw, { today }).errors.map((e) => `${e.field}:${e.code}`);
const base = { states: ["PNG"], from: "pen" };

test("map data: 16 states, same codes and names as the backend, every gateway in a known state", () => {
  assert.deepEqual([...REGION_CODES].sort(), Object.keys(NLU_REGIONS).sort());
  for (const c of REGION_CODES) assert.equal(REGIONS[c].name, NLU_REGIONS[c], c);
  assert.deepEqual(Object.keys(PATHS).sort(), [...REGION_CODES].sort());
  assert.deepEqual([...DRAW_ORDER].sort(), [...REGION_CODES].sort());
  for (const c of REGION_CODES) { assert.match(PATHS[c].d, /^M[\d. L-]+Z/, c); assert.ok(PATHS[c].d.length > 40); }
  assert.equal(VIEWBOX.length, 4);
  for (const g of GATEWAYS) assert.ok(REGIONS[g.region], g.id + " region");
  assert.equal(new Set(GATEWAYS.map((g) => g.id)).size, GATEWAYS.length, "unique gateway ids");
  // tiny states are flagged so the UI gives them a bigger tap target
  for (const c of ["KUL", "PJY", "LBN", "PNG", "PLS", "MLK"]) assert.equal(REGIONS[c].tiny, true, c);
  for (const c of ["PHG", "SWK", "SBH", "JHR"]) assert.equal(REGIONS[c].tiny, false, c);
  // gateway sanity: inside the country's box and on the right side of the sea
  for (const g of GATEWAYS) { assert.ok(g.lat > 0.8 && g.lat < 7.5 && g.lng > 99.4 && g.lng < 119.5, g.id); assert.equal(REGIONS[g.region].east, g.lng > 108, g.id); }
});

test("a minimal valid plan gets sensible defaults (round trip, 2 days per state)", () => {
  const p = ok(base);
  assert.deepEqual([p.states, p.from, p.to, p.days, p.days_defaulted, p.budget, p.start, p.end], [["PNG"], "pen", "pen", 2, true, null, null, null]);
  assert.equal(ok({ states: ["PNG", "KDH", "PRK", "SGR"], from: "kul-t1" }).days, 8);
  assert.equal(ok({ states: ["PNG", "KDH", "PRK", "SGR", "MLK", "JHR"], from: "kul-t1" }).days, 12);
});

test("states are required, known, unique and limited", () => {
  assert.deepEqual(codes({ from: "pen" }), ["states:states_required"]);
  assert.deepEqual(codes({ states: [], from: "pen" }), ["states:states_required"]);
  assert.deepEqual(codes({ states: "PNG", from: "pen" }), ["states:states_required"]);
  assert.deepEqual(codes({ states: ["XXX"], from: "pen" }), ["states:states_invalid"]);
  assert.deepEqual(codes({ states: ["PNG", 5], from: "pen" }), ["states:states_invalid"]);
  assert.deepEqual(codes({ states: ["__proto__"], from: "pen" }), ["states:states_invalid"]);
  assert.deepEqual(codes({ states: ["PNG", "KDH", "PRK", "SGR", "MLK", "JHR", "PHG"], from: "pen" }), ["states:states_too_many"]);
  assert.deepEqual(ok({ states: ["PNG", "PNG", "KDH"], from: "pen" }).states, ["PNG", "KDH"], "duplicates collapse");
});

test("gateways: arrival required, departure defaults to arrival, unknown ids refused", () => {
  assert.deepEqual(codes({ states: ["PNG"] }), ["from:from_required"]);
  assert.deepEqual(codes({ states: ["PNG"], from: "zzz" }), ["from:from_invalid"]);
  assert.deepEqual(codes({ states: ["PNG"], from: "pen", to: "nope" }), ["to:to_invalid"]);
  assert.deepEqual(codes({ states: ["PNG"], from: "constructor" }), ["from:from_invalid"]);
  assert.equal(ok({ ...base, to: "jhb" }).to, "jhb");
  assert.equal(ok({ ...base, to: "" }).to, "pen");
});

test("dates: real calendar dates only, not in the past, within a year, end after start", () => {
  assert.equal(dayNumber("2027-02-29"), null);
  assert.equal(dayNumber("2028-02-29") !== null, true);
  assert.equal(dayNumber("2026-13-01"), null);
  assert.equal(dayNumber("2026-1-5"), null);
  assert.equal(dayNumber("26-12-05"), null);
  assert.equal(dayNumber(20261205), null);
  assert.deepEqual(codes({ ...base, start: "2026-02-30" }), ["start:date_invalid"]);
  assert.deepEqual(codes({ ...base, start: "yesterday" }), ["start:date_invalid"]);
  assert.deepEqual(codes({ ...base, start: "2026-12-01" }), ["start:start_past"]);
  assert.equal(ok({ ...base, start: "2026-12-02" }).start, "2026-12-02", "today is allowed");
  assert.deepEqual(codes({ ...base, start: "2028-01-01" }), ["start:start_far"]);
  assert.deepEqual(codes({ ...base, start: "2026-12-10", end: "2026-12-09" }), ["end:end_before_start"]);
  assert.deepEqual(codes({ ...base, end: "2026-12-10" }), ["end:end_needs_start"]);
  assert.deepEqual(codes({ ...base, start: "2026-12-10", end: "2027-01-05" }), ["end:trip_too_long"]);
  const p = ok({ ...base, start: "2026-12-10", end: "2026-12-14" });
  assert.deepEqual([p.days, p.days_defaulted], [5, false], "days derived from the dates (inclusive)");
  assert.equal(ok({ ...base, start: "2026-12-10", end: "2026-12-10" }).days, 1);
});

test("days: whole number 1..14, consistent with dates, at least one per state", () => {
  for (const bad of [0, -1, 15, 2.5, "abc", "1e1", "3.0", NaN, Infinity, {}, [], true]) assert.deepEqual(codes({ ...base, days: bad }), ["days:days_invalid"], JSON.stringify(bad));
  assert.equal(ok({ ...base, days: "7" }).days, 7, "digit strings from a form field are fine");
  assert.equal(ok({ ...base, days: 14 }).days, 14);
  assert.deepEqual(codes({ ...base, start: "2026-12-10", end: "2026-12-12", days: 5 }), ["days:days_mismatch"]);
  assert.equal(ok({ ...base, start: "2026-12-10", end: "2026-12-12", days: 3 }).days, 3);
  const withStart = ok({ ...base, start: "2026-12-10", days: 4 });
  assert.equal(withStart.end, "2026-12-13", "start + days gives the end date");
  assert.deepEqual(codes({ states: ["PNG", "KDH", "PRK"], from: "pen", days: 2 }), ["days:days_lt_states"]);
  assert.deepEqual(codes({ states: ["PNG", "KDH", "PRK"], from: "pen", start: "2026-12-10", end: "2026-12-11" }), ["end:days_lt_states"]);
});

test("budget: optional whole RM, with sane limits", () => {
  assert.equal(ok({ ...base, budget: 1200 }).budget, 1200);
  assert.equal(ok({ ...base, budget: "800" }).budget, 800);
  assert.equal(ok({ ...base, budget: "" }).budget, null);
  for (const bad of [-5, 0, 29.5, "12.5", "RM100", "1,000", "1e3", NaN, Infinity, {}]) { const c = codes({ ...base, budget: bad }); assert.ok(c.length === 1 && /^budget:/.test(c[0]), JSON.stringify(bad) + " -> " + c); }
  assert.deepEqual(codes({ ...base, budget: 29 }), ["budget:budget_low"]);
  assert.deepEqual(codes({ ...base, budget: LIMITS.maxBudget + 1 }), ["budget:budget_high"]);
});

test("errors are collected together (one pass shows everything wrong) and never throw on junk", () => {
  assert.deepEqual(codes({ states: [], from: "", start: "x", days: 99, budget: -1 }).sort(), ["budget:budget_low", "days:days_invalid", "from:from_required", "start:date_invalid", "states:states_required"].sort());
  for (const junk of [null, undefined, 5, "x", [], () => 1]) assert.equal(validatePlan(junk, { today }).ok, false);
});

test("order: arrival gateway first, departure last, the user's own example comes out KL area -> Perak -> Penang", () => {
  const p = ok({ states: ["PNG", "SGR", "PRK"], from: "kul-t1", to: "pen", days: 5 });
  assert.deepEqual(orderStates(p).order, ["SGR", "PRK", "PNG"]);
  const back = ok({ states: ["PNG", "SGR", "PRK"], from: "pen", to: "kul-t1", days: 5 });
  assert.deepEqual(orderStates(back).order, ["PNG", "PRK", "SGR"], "reversed trip, reversed order");
  const south = ok({ states: ["MLK", "JHR", "SGR"], from: "kul-t2", to: "jhb", days: 5 });
  assert.deepEqual(orderStates(south).order, ["SGR", "MLK", "JHR"]);
});

test("order: the departure airport really decides the last state (same states, different end, different order)", () => {
  const to = (g) => orderStates(ok({ states: ["PNG", "JHR"], from: "kul-t1", to: g, days: 4 })).order;
  assert.deepEqual(to("jhb"), ["PNG", "JHR"], "ending at Senai (Johor): Penang first, Johor last");
  assert.deepEqual(to("pen"), ["JHR", "PNG"], "ending at Penang: Johor first, Penang last");
  assert.deepEqual(to("kul-t1"), to("kul-t1"));
});

test("order: the sea crossing is flagged, and each side of the sea is grouped (one flight, not three)", () => {
  const p = ok({ states: ["SBH", "PNG", "SWK", "SGR"], from: "kul-t1", to: "kch", days: 8 });
  const o = orderStates(p);
  assert.equal(o.flights, 1);
  assert.equal(o.hops.length, 1);
  const peninsula = o.order.filter((c) => !REGIONS[c].east);
  assert.deepEqual(o.order.slice(0, peninsula.length), peninsula, "peninsular states first, then Borneo");
  assert.equal(orderStates(ok({ states: ["PNG", "KDH"], from: "pen", days: 4 })).flights, 0);
  // arriving in Borneo for a peninsular-only trip costs two flights (there and back), also flagged
  assert.equal(orderStates(ok({ states: ["PNG"], from: "bki", to: "bki", days: 3 })).hops.length, 2);
});

test("order: deterministic and a permutation of the chosen states", () => {
  const p = ok({ states: ["JHR", "KTN", "PRK", "MLK", "TRG", "PHG"], from: "kul-t1", to: "jhb", days: 12 });
  const a = orderStates(p).order, b = orderStates({ ...p, states: [...p.states].reverse() }).order;
  assert.deepEqual([...a].sort(), [...p.states].sort());
  assert.deepEqual(a, b, "the order does not depend on the order the user clicked the states");
});

test("days are split evenly with the remainder going to the first states, never zero", () => {
  assert.deepEqual(allocateDays(["A", "B", "C"], 7).map((x) => x.days), [3, 2, 2]);
  assert.deepEqual(allocateDays(["A", "B", "C"], 3).map((x) => x.days), [1, 1, 1]);
  assert.equal(allocateDays(["A", "B", "C", "D", "E", "F"], 14).reduce((s, x) => s + x.days, 0), 14);
  assert.ok(allocateDays(["A", "B"], 2).every((x) => x.days >= 1));
});

test("today in Malaysia time, and date helpers", () => {
  assert.equal(todayMY(Date.UTC(2026, 11, 2, 15, 59)), "2026-12-02");
  assert.equal(todayMY(Date.UTC(2026, 11, 2, 16, 0)), "2026-12-03", "16:00 UTC is midnight in Malaysia");
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});

test("the sentence sent to the chat names the states in order and both airports, and is plain text", () => {
  const p = ok({ states: ["PNG", "SGR", "PRK"], from: "kul-t1", to: "pen", days: 5 });
  const s = planSentence(p, orderStates(p).order);
  assert.match(s, /5-day trip through Selangor, Perak and Penang/);
  assert.match(s, /KLIA Terminal 1/);
  assert.match(s, /Penang International Airport/);
  assert.match(planSentence(ok({ states: ["KDH"], from: "lgk", days: 2 }), ["KDH"]), /through Kedah, arriving at Langkawi International Airport and leaving from the same place\.$/);
});

for (const code of ["ms", "zh"]) {
  test(`${code}: every state name and airport name has a translation (they are looked up dynamically, so the scanner cannot see them)`, async () => {
    const load = async (n) => (await import(pathToFileURL(path.resolve("public/lang", n + ".js")).href)).default;
    const d = { ...(await load(code)), ...(await load(code + ".setup")), ...(await load(code + ".plan")) };
    const names = [...REGION_CODES.map((c) => REGIONS[c].name), ...GATEWAYS.map((g) => g.name)];
    assert.deepEqual(names.filter((n) => typeof d[n] !== "string" || !d[n].trim()), []);
    // airport names keep a trailing bracket so the short form (text before the bracket) works in every language
    for (const g of GATEWAYS) if (g.name.includes("(")) assert.ok(d[g.name].includes("(") || d[g.name].includes("（"), g.name);
  });
}

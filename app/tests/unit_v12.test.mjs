// My trips views: composition donut, timeline order, route map geometry, calendar file.
import test from "node:test";
import assert from "node:assert/strict";
import { composition, donutArcs, timelineDays, projectLatLng, routeStops, routeLegs, viewFor, declutter, isEast, buildIcs, foldLine, validDate, humanize } from "../public/tripviz.js";
import { REGIONS } from "../public/regions.js";
import { BBOX, VIEWBOX } from "../public/map-my.js";
const P = (type, kind, extra = {}) => ({ place: { type, kind: Array.isArray(kind) ? kind : [kind], ...extra }, day: null, ...extra.e });
test("composition: parts add up to the whole, biggest first, tail merged into Other", () => {
  const e = [P("attraction", "heritage"), P("attraction", "heritage"), P("attraction", "heritage"), P("attraction", "nature"), P("restaurant", "malay"), P("restaurant", "malay"), P("restaurant", "chinese"), P("restaurant", "indian"), P("attraction", "museum_art"), P("attraction", "beach")];
  const c = composition(e, 4);
  assert.equal(c.total, 10); assert.equal(c.sights, 6); assert.equal(c.food, 4);
  assert.equal(c.segments.reduce((s, x) => s + x.n, 0), 10);
  assert.equal(c.segments.length, 4); assert.equal(c.segments.at(-1).key, "other");
  assert.ok(c.segments[0].n >= c.segments[1].n);
  assert.equal(c.segments[0].key, "sight:heritage");
});
test("composition: a place with several categories counts once; missing kind is 'other'; deleted places are skipped", () => {
  const c = composition([{ place: { type: "attraction", kind: ["a", "b", "c"] } }, { place: { type: "restaurant", kind: [] } }, { place: null }]);
  assert.equal(c.total, 2); assert.deepEqual(c.segments.map((s) => s.key).sort(), ["food:other", "sight:a"]);
  assert.deepEqual(composition([]).segments, []); assert.equal(composition(null).total, 0);
});
test("donutArcs: arcs are contiguous and fill the circle exactly", () => {
  const arcs = donutArcs([{ n: 1 }, { n: 2 }, { n: 1 }], 40);
  const C = 2 * Math.PI * 40;
  assert.ok(Math.abs(arcs.reduce((s, a) => s + a.dash, 0) - C) < 1e-9);
  assert.ok(Math.abs(arcs[1].offset + arcs[0].dash) < 1e-9);
  assert.ok(Math.abs(arcs[2].offset + arcs[0].dash + arcs[1].dash) < 1e-9);
  assert.deepEqual(donutArcs([], 40), []);
});
test("timelineDays: days ascending, unscheduled last, insertion order kept inside a day", () => {
  const e = [{ id: "a", day: 2 }, { id: "b", day: null }, { id: "c", day: 1 }, { id: "d", day: 2 }, { id: "e", day: 1 }];
  const t = timelineDays(e);
  assert.deepEqual(t.map((x) => x.day), [1, 2, null]);
  assert.deepEqual(t[0].items.map((x) => x.id), ["c", "e"]); assert.deepEqual(t[1].items.map((x) => x.id), ["a", "d"]);
});
test("projection: the centre of every state lands inside that state's drawn outline box (formula matches the map)", () => {
  for (const [code, r] of Object.entries(REGIONS)) {
    const [x, y] = projectLatLng(r.center[0], r.center[1]); const [x0, y0, x1, y1] = BBOX[code];
    assert.ok(x >= x0 && x <= x1 && y >= y0 && y <= y1, code + " centre " + x.toFixed(1) + "," + y.toFixed(1) + " not in " + BBOX[code]);
  }
});
test("projection: known places fall in the right state, north is up, Borneo is to the east", () => {
  const inBox = (code, lat, lng, m = 0) => { const [x, y] = projectLatLng(lat, lng); const [x0, y0, x1, y1] = BBOX[code]; return x >= x0 - m && x <= x1 + m && y >= y0 - m && y <= y1 + m; };
  assert.ok(inBox("SBH", 5.98, 116.07), "Kota Kinabalu in Sabah"); assert.ok(inBox("SWK", 1.55, 110.34), "Kuching in Sarawak");
  assert.ok(inBox("PNG", 5.41, 100.33, 6), "George Town in Penang"); assert.ok(inBox("SGR", 3.14, 101.69, 8) || inBox("KUL", 3.14, 101.69, 8), "Kuala Lumpur");
  assert.ok(inBox("MLK", 2.19, 102.25, 6), "Melaka");
  assert.ok(projectLatLng(5.4, 100.3)[1] < projectLatLng(2.2, 102.2)[1], "Penang is above Melaka");
  assert.ok(projectLatLng(5.98, 116.07)[0] > projectLatLng(3.1, 103.4)[0], "Sabah is right of the east coast");
});
test("routeStops / routeLegs: numbered in order, no-coordinate stops left out, the sea crossing is a flight", () => {
  const p = routeStops([{ lat: 2.19, lng: 102.25, name: "a" }, { lat: null, lng: null, name: "x" }, { lat: 5.98, lng: 116.07, name: "b" }, { lat: 5.4, lng: 100.3, name: "c" }]);
  assert.deepEqual(p.map((x) => x.n), [1, 2, 3]); assert.deepEqual(p.map((x) => x.name), ["a", "b", "c"]);
  assert.deepEqual(routeLegs(p).map((l) => l.flight), [true, true]); assert.deepEqual(routeLegs(p.slice(0, 1)), []);
  assert.deepEqual(routeStops(undefined), []);
  assert.ok(isEast(116) && !isEast(101));
});
test("viewFor: whole map when not zoomed or empty; zoomed view contains the trip, keeps the map's shape and stays inside the map", () => {
  assert.deepEqual(viewFor(["MLK"], [], { zoomed: false }), VIEWBOX); assert.deepEqual(viewFor([], []), VIEWBOX);
  const p = routeStops([{ lat: 2.19, lng: 102.25 }, { lat: 2.3, lng: 102.2 }]);
  const v = viewFor(["MLK"], p);
  assert.ok(v[2] < VIEWBOX[2] / 2, "zoomed in"); assert.ok(Math.abs(v[2] / v[3] - VIEWBOX[2] / VIEWBOX[3]) < 1e-6, "same aspect");
  const [b0, b1, b2, b3] = BBOX.MLK; assert.ok(v[0] <= b0 && v[1] <= b1 && v[0] + v[2] >= b2 && v[1] + v[3] >= b3, "whole state visible");
  for (const q of p) assert.ok(q.x >= v[0] && q.x <= v[0] + v[2] && q.y >= v[1] && q.y <= v[1] + v[3], "stop visible");
  assert.ok(v[0] >= VIEWBOX[0] && v[1] >= VIEWBOX[1] && v[0] + v[2] <= VIEWBOX[0] + VIEWBOX[2] + 1e-6 && v[1] + v[3] <= VIEWBOX[1] + VIEWBOX[3] + 1e-6);
  assert.deepEqual(viewFor(["SBH", "KUL"], routeStops([{ lat: 5.98, lng: 116.07 }, { lat: 3.1, lng: 101.7 }])), VIEWBOX, "both sides: the whole map");
  for (const code of Object.keys(BBOX)) { const w = viewFor([code], []); assert.ok(w[0] >= VIEWBOX[0] - 1e-6 && w[0] + w[2] <= VIEWBOX[0] + VIEWBOX[2] + 1e-6, code); }
});
test("declutter: markers never overlap, stay inside, are deterministic and the input is not changed", () => {
  const same = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, x: 300, y: 200 }));
  const b = { min: 28, x0: 36, x1: 604, y0: 36, y1: 324 };
  const out = declutter(same, b);
  assert.ok(same.every((p) => p.x === 300 && p.y === 200), "input untouched");
  for (let i = 0; i < out.length; i++) { assert.ok(out[i].x >= 36 && out[i].x <= 604 && out[i].y >= 36 && out[i].y <= 324); for (let j = i + 1; j < out.length; j++) assert.ok(Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y) >= 27, i + "," + j); }
  assert.deepEqual(declutter(same, b), out); assert.deepEqual(declutter([], b), []);
});
test("ics: valid structure, CRLF, all-day events on the right dates (incl. month end), escaping", () => {
  const ics = buildIcs({ name: "Penang; fun, trip", startDate: "2026-12-30", now: new Date("2026-12-02T01:02:03Z"), uid: "u1",
    days: [{ day: 1, items: [{ name: "Cafe A", city: "George Town" }] }, { day: 3, items: [{ name: "Fort, big", city: null }] }, { day: null, items: [{ name: "x" }] }, { day: 2, items: [] }] });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(ics.split("\r\n").every((l) => !l.includes("\n")), true);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2); assert.equal((ics.match(/END:VEVENT/g) || []).length, 2);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261230\r\n") && ics.includes("DTEND;VALUE=DATE:20261231\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270101\r\n") && ics.includes("DTEND;VALUE=DATE:20270102\r\n"), "day 3 crosses the new year");
  const BS = String.fromCharCode(92);
  assert.ok(ics.includes("X-WR-CALNAME:Penang" + BS + "; fun" + BS + ", trip"));
  assert.ok(ics.includes("DTSTAMP:20261202T010203Z")); assert.ok(ics.includes("1. Cafe A (George Town)")); assert.ok(ics.includes("Fort" + BS + ", big"));
});
test("ics: lines fold at 75 octets without splitting a character, and unfold back to the original", () => {
  const long = "SUMMARY:" + "中文测试".repeat(20) + "abc".repeat(30);
  const folded = foldLine(long);
  for (const l of folded.split("\r\n")) assert.ok(new TextEncoder().encode(l).length <= 75, l.length + "");
  assert.equal(folded.replace(/\r\n /g, ""), long);
});
test("ics: rejects a missing or impossible start date", () => {
  for (const d of ["", "2026-02-30", "26-12-01", null, "2026-13-01"]) assert.throws(() => buildIcs({ name: "x", startDate: d, days: [] }));
  assert.equal(validDate("2028-02-29"), true); assert.equal(validDate("2027-02-29"), false);
});
test("humanize", () => { assert.equal(humanize("museum_art"), "Museum art"); assert.equal(humanize(""), "Other"); });

// ---- ordering model (drag and drop / up and down) ----
import { buildFlat, flatToItems, moveTo, moveStep, insertIndexFor, dateLabel } from "../public/tripviz.js";
const E = (id, day) => ({ id, day });
const shape = (flat) => flat.map((x) => (x.t === "h" ? "H" + (x.day ?? "-") : x.e.id)).join(" ");
test("buildFlat: a header per day, entries under their day, one spare day, unscheduled last", () => {
  assert.equal(shape(buildFlat([E("a", 1), E("b", 1), E("c", 3), E("d", null)])), "H1 a b H2 H3 c H4 H- d");
  assert.equal(shape(buildFlat([E("a", null), E("b", null)])), "H1 H- a b");
  assert.equal(shape(buildFlat([])), "H1 H-");
  assert.equal(shape(buildFlat([E("a", 14)])), "H1 H2 H3 H4 H5 H6 H7 H8 H9 H10 H11 H12 H13 H14 a H-", "never beyond day 14");
  assert.equal(buildFlat(undefined)[0].t, "h");
});
test("flatToItems: every place once, with the day of the header above it", () => {
  assert.deepEqual(flatToItems(buildFlat([E("a", 1), E("b", 2), E("c", null)])), [{ id: "a", day: 1 }, { id: "b", day: 2 }, { id: "c", day: null }]);
  assert.deepEqual(flatToItems([]), []);
});
test("moveStep: swaps with the neighbour; stepping over a header changes the day; the ends are fixed", () => {
  const f = buildFlat([E("a", 1), E("b", 1), E("c", 2)]); // H1 a b H2 c H3 H-
  assert.equal(shape(moveStep(f, "b", -1)), "H1 b a H2 c H3 H-");
  assert.equal(shape(moveStep(f, "b", 1)), "H1 a H2 b c H3 H-", "b steps into day 2, first");
  assert.equal(shape(moveStep(f, "c", -1)), "H1 a b c H2 H3 H-", "c steps back into the end of day 1");
  assert.equal(shape(moveStep(f, "a", -1)), shape(f), "cannot go above the first day");
  const last = buildFlat([E("a", 1)]); assert.equal(shape(moveStep(last, "a", 1)), "H1 H2 a H-", "down over the spare day header");
  assert.equal(shape(moveStep(buildFlat([E("z", null)]), "z", 1)), "H1 H- z", "already last");
  assert.equal(shape(moveStep(f, "nope", 1)), shape(f));
  assert.deepEqual(flatToItems(moveStep(f, "b", 1)), [{ id: "a", day: 1 }, { id: "b", day: 2 }, { id: "c", day: 2 }]);
});
test("moveTo: lands at the slot, never above the first day, nothing lost or doubled", () => {
  const f = buildFlat([E("a", 1), E("b", 1), E("c", 2)]);
  assert.equal(shape(moveTo(f, "a", 3)), "H1 b H2 a c H3 H-");
  assert.equal(shape(moveTo(f, "c", 0)), "H1 c a b H2 H3 H-", "index 0 is clamped below the first header");
  assert.equal(shape(moveTo(f, "a", 99)), "H1 b H2 c H3 H- a", "far past the end: last place");
  for (const id of ["a", "b", "c"]) for (let k = -2; k < 10; k++) { const out = moveTo(f, id, k); assert.equal(out.length, f.length); assert.deepEqual(flatToItems(out).map((x) => x.id).sort(), ["a", "b", "c"]); assert.equal(out[0].t, "h"); }
});
test("insertIndexFor: counts the rows above the pointer", () => {
  assert.equal(insertIndexFor([10, 30, 50], 0), 0); assert.equal(insertIndexFor([10, 30, 50], 31), 2); assert.equal(insertIndexFor([10, 30, 50], 999), 3); assert.equal(insertIndexFor([], 5), 0);
});
test("dateLabel: the date of day n, empty without a start date, and across a month end", () => {
  assert.match(dateLabel("2027-03-05", 1), /5/); assert.match(dateLabel("2027-03-05", 1), /Mar/);
  assert.match(dateLabel("2027-02-27", 3), /1 Mar/, "Feb 27 + 2 days = Mar 1 (2027 is not a leap year)");
  assert.equal(dateLabel(null, 1), ""); assert.equal(dateLabel("bad", 1), ""); assert.equal(dateLabel("2027-03-05", 0), ""); assert.equal(dateLabel("2027-03-05", null), "");
});

// ---- booking links: curated, official, safe ----
import { BOOKING, bookingUrl } from "../public/booking.js";
import fs2 from "node:fs";
test("booking links: every id is a real attraction, https, no resellers, no tracking, lookup is safe", () => {
  const raw = JSON.parse(fs2.readFileSync(new URL("../../dataset/out/attractions.json", import.meta.url), "utf8")); const ids = new Set((raw.items || raw).map((x) => x.id));
  const bad = /klook|traveloka|trip\.com|agoda|kkday|viator|tripadvisor|globaltix|ticket2u|shopee|lazada/i;
  assert.ok(Object.keys(BOOKING).length >= 15);
  for (const [id, u] of Object.entries(BOOKING)) {
    assert.ok(ids.has(id), id + " is not in the dataset"); const url = new URL(u);
    assert.equal(url.protocol, "https:", id); assert.ok(!bad.test(url.hostname), id + " is a reseller"); assert.equal(url.search, "", id + " has parameters");
  }
  assert.equal(bookingUrl("att-sgr-002"), "https://sunwaylagoon.com/etickets/");
  assert.equal(bookingUrl("att-nope"), null); assert.equal(bookingUrl("constructor"), null); assert.equal(bookingUrl("__proto__"), null);
});

// ---- deeper quiz round ----
import { BANK } from "../public/quiz-bank.js";
import { pickQuestions, pickDeeper, scoreAnswers, AXIS_KEYS as AK } from "../public/quizcore.js";
import { mulberry32 } from "../public/quizcore.js";
const answerAll = (qs, v) => Object.fromEntries(qs.map((q) => [q.id, typeof v === "function" ? v(q) : v]));
test("deeper round: 6 new questions, never a repeat of the first round, none twice, at most 2 per axis", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = mulberry32(seed); const first = pickQuestions(BANK, 8, rng); const ans = answerAll(first, (q) => (q.opts[0].v));
    const more = pickDeeper(BANK, ans, 6, rng);
    assert.equal(more.length, 6);
    assert.equal(new Set(more.map((q) => q.id)).size, 6);
    for (const q of more) assert.ok(!first.some((f) => f.id === q.id), "repeated " + q.id);
    const per = {}; for (const q of more) per[q.axis] = (per[q.axis] || 0) + 1;
    assert.ok(Math.max(...Object.values(per)) <= 2);
  }
});
test("deeper round: goes to the axes with the least evidence (unasked, 'either' or cancelling answers first)", () => {
  // axes answered clearly twice (pace, social, nature) vs unasked (food, plan): the unasked axes must get questions first
  const ans = { p1: 1, p2: 1, s1: -1, s2: -1, n1: 1, n2: 1 };
  const ids = pickDeeper(BANK, ans, 4, mulberry32(7)).map((q) => q.axis);
  assert.ok(ids.includes("food") && ids.includes("plan") && ids.includes("spend") && ids.includes("adventure"), ids.join());
  // an axis whose answers cancel out is "unsure" and outranks a clear one with the same count
  const ans2 = { p1: 1, p2: -1, s1: 1, s2: 1, n1: 1, n2: 1, a1: 1, a2: 1, m1: 1, m2: 1, f1: 1, f2: 1, l1: 1, l2: 1 };
  assert.equal(pickDeeper(BANK, ans2, 1, mulberry32(3))[0].axis, "pace");
  // "either" answers count as little evidence as cancelling ones
  const ans3 = { p1: 0, p2: 0, s1: 1, s2: 1, n1: 1, n2: 1, a1: 1, a2: 1, m1: 1, m2: 1, f1: 1, f2: 1, l1: 1, l2: 1 };
  assert.equal(pickDeeper(BANK, ans3, 1, mulberry32(3))[0].axis, "pace");
});
test("deeper round: combined scoring uses all answers; unaffected axes keep their value; stays in [-1,1]", () => {
  const first = { p1: 1, p2: 1, s1: -1 }; const base = scoreAnswers(BANK, first);
  const more = { ...first, p3: 1, s2: -1, s3: -1 }; const all = scoreAnswers(BANK, more);
  assert.ok(all.style.pace > base.style.pace, "a third agreeing answer strengthens pace");
  assert.ok(all.style.social < base.style.social);
  assert.equal(all.style.nature, base.style.nature);
  for (const ax of AK) assert.ok(Math.abs(all.style[ax]) < 1);
  assert.deepEqual(all.asked.pace, 3);
});
test("deeper round: runs out gracefully", () => {
  const every = answerAll(BANK, 1); assert.deepEqual(pickDeeper(BANK, every, 6), []);
  const most = answerAll(BANK.slice(0, 17), 1); const r = pickDeeper(BANK, most, 6); assert.equal(r.length, 3);
  assert.deepEqual(pickDeeper(BANK, {}, 0), []);
  assert.equal(pickDeeper(BANK, { zz: 1, p1: 7 }, 6).length, 6, "unknown ids and bad values are ignored");
  assert.equal(pickDeeper([], {}, 6).length, 0);
});
test("deeper round: does not change the first round (pickQuestions still balanced, 8 questions)", () => {
  for (let s = 1; s <= 40; s++) { const q = pickQuestions(BANK, 8, mulberry32(s)); assert.equal(q.length, 8); assert.equal(new Set(q.map((x) => x.axis)).size, 7); }
});

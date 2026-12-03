// Unit tests for pure trip rules (R21 badges, R22 route, R23 budget) and session helpers.
import test from "node:test";
import assert from "node:assert/strict";
import { badgesFor, budgetOf, planRoute, mapsUrl } from "../src/lib/tripcalc.js";
import { sanitizeProfile, readCookie } from "../src/auth.js";

const rest = (o = {}) => ({ id: "r1", type: "restaurant", name: "R", lat: 3.1, lng: 101.7, price: { min: 10, max: 20 }, halal_status: "jakim_certified", allergens: [], ...o });
const att = (id, lat, lng, o = {}) => ({ id, type: "attraction", name: id, lat, lng, price: null, halal_status: null, allergens: [], ...o });
const entry = (id, place, o = {}) => ({ id, tier: "must", visited: false, place, ...o });

test("badges: halal user, unknown halal status is flagged (never assumed safe)", () => {
  assert.equal(badgesFor({ halal: true }, rest({ halal_status: "unknown" }))[0].code, "halal_unverified");
  assert.equal(badgesFor({ halal: true }, rest({ halal_status: null }))[0].code, "halal_unverified");
  assert.equal(badgesFor({ halal: true }, rest({ halal_status: "non_halal" }))[0].code, "non_halal");
  assert.equal(badgesFor({ halal: true }, rest({ halal_status: "pork_free" }))[0].code, "halal_uncertified");
  assert.deepEqual(badgesFor({ halal: true }, rest({ halal_status: "jakim_certified" })), []);
  assert.deepEqual(badgesFor({ halal: true }, rest({ halal_status: "muslim_owned" })), []);
});
test("badges: non-halal user gets no halal badge; allergens flagged with text", () => {
  assert.deepEqual(badgesFor({ halal: false }, rest({ halal_status: "unknown" })), []);
  const b = badgesFor({ allergens: ["tree_nut", "peanut"] }, rest({ allergens: ["tree_nut"] }));
  assert.equal(b.length, 1); assert.equal(b[0].text, "Contains tree nut");
});
test("badges: a place missing from our data is shown as unavailable, attractions never get food badges", () => {
  assert.equal(badgesFor({ halal: true }, null)[0].code, "unavailable");
  assert.deepEqual(badgesFor({ halal: true, allergens: ["egg"] }, att("a", 3, 101)), []);
});

test("budget: unknown prices are counted as unknown, never as zero", () => {
  const b = budgetOf([entry("1", rest()), entry("2", rest({ price: null })), entry("3", null), entry("4", att("a", 3, 101, { price: { min: 0, max: 0 } }))]);
  assert.equal(b.min, 10); assert.equal(b.max, 20); assert.equal(b.priced, 2); assert.equal(b.unknown, 2);
});

test("route: nearest-neighbour order and nothing is lost", () => {
  const es = [entry("a", att("A", 3.0, 101.0)), entry("c", att("C", 3.0, 101.2)), entry("b", att("B", 3.0, 101.1)), entry("v", att("V", 3, 101.3), { visited: true }), entry("n", att("N", NaN, NaN)), entry("x", null)];
  const p = planRoute(es, 1, "a");
  assert.deepEqual(p.days[0].stops.map((s) => s.name), ["A", "B", "C"]);
  assert.equal(p.days[0].stops.length + p.skipped.length, es.length);
  assert.deepEqual(p.skipped.map((s) => s.reason).sort(), ["no_coordinates", "unavailable", "visited"]);
});
test("route: days split evenly, clamped, and never more days than stops", () => {
  const es = Array.from({ length: 5 }, (_, i) => entry("e" + i, att("P" + i, 3 + i * 0.01, 101)));
  assert.deepEqual(planRoute(es, 2).days.map((d) => d.stops.length), [3, 2]);
  assert.equal(planRoute(es, 99).days.length, 5);
  assert.equal(planRoute(es, 0).days.length, 1);
  assert.equal(planRoute([], 2).days.length, 0);
});
test("maps link: single stop, multi-stop, waypoint cap reported", () => {
  const s = (i) => ({ lat: 3 + i / 100, lng: 101 });
  assert.match(mapsUrl([s(0)]), /search\/\?api=1&query=/);
  assert.match(mapsUrl([s(0), s(1), s(2)]).url, /dir\/\?api=1&origin=.*&destination=.*&waypoints=/);
  const long = mapsUrl(Array.from({ length: 14 }, (_, i) => s(i)));
  assert.equal(long.truncated, true);
  assert.equal(decodeURIComponent(long.url).split("waypoints=")[1].split("|").length, 9);
});

// v5 added setup/travel-style fields to the profile contract (R31); old shapes get these defaults
const NEW_DEFAULTS = { lang: null, name: "", style: null, use_style: true, setup: null, home: null };
test("profile sanitiser drops unknown allergens and non-boolean flags", () => {
  assert.deepEqual(sanitizeProfile({ halal: "yes", vegetarian: true, allergens: ["egg", "egg", "lava", 5] }), { halal: false, vegetarian: true, allergens: ["egg"], ...NEW_DEFAULTS });
  assert.deepEqual(sanitizeProfile(null), { halal: false, vegetarian: false, allergens: [], ...NEW_DEFAULTS });
});
test("cookie reader picks the right cookie", () => {
  const r = (c) => ({ headers: { get: () => c } });
  assert.equal(readCookie(r("a=1; cuti2u_sid=abc; b=2")), "abc");
  assert.equal(readCookie(r("xcuti2u_sid=bad")), null);
  assert.equal(readCookie(r(null)), null);
});

// R35: Google Maps links search by name + city, centred on our (approximate) coordinates. Pure functions, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import { placeQuery, placeUrl, stopText } from "../public/maps.js";
import { mapsUrl } from "../src/lib/tripcalc.js";

const wah = { name: "Wong Ah Wah Restaurant (Jalan Alor)", city: "Kuala Lumpur", lat: 3.1459, lng: 101.7088 };

test("query: brackets removed, city added once, Malaysia appended", () => {
  assert.equal(placeQuery(wah), "Wong Ah Wah Restaurant, Kuala Lumpur, Malaysia");
  assert.equal(placeQuery({ name: "Georgetown Heritage Cafe", city: "George Town" }), "Georgetown Heritage Cafe, George Town, Malaysia");
  assert.equal(placeQuery({ name: "Melaka River Cruise", city: "melaka" }), "Melaka River Cruise, Malaysia", "city already in the name is not repeated (case-insensitive)");
  assert.equal(placeQuery({ name: "吉隆坡双子塔", city: "吉隆坡" }), "吉隆坡双子塔, Malaysia");
  assert.equal(placeQuery({ name: { en: "Petronas Twin Towers", ms: "x" }, city: "Kuala Lumpur" }), "Petronas Twin Towers, Kuala Lumpur, Malaysia");
  assert.equal(placeQuery({ city: "Ipoh" }), "");
  assert.equal(placeQuery(null), "");
});

test("single place: name search centred on the coordinates", () => {
  const u = placeUrl(wah);
  assert.ok(u.startsWith("https://www.google.com/maps/search/Wong%20Ah%20Wah%20Restaurant%2C%20Kuala%20Lumpur%2C%20Malaysia/@3.14590,101.70880,17z"), u);
  assert.ok(!u.includes("("), "no raw brackets in the URL");
});

test("single place: falls back safely", () => {
  // no valid coordinates -> documented name search
  assert.equal(placeUrl({ name: "Kek Lok Si Temple", city: "Penang", lat: null, lng: undefined }), "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Kek Lok Si Temple, Penang, Malaysia"));
  // coordinates outside Malaysia are never used to centre the map (a bad pin would misplace the search)
  assert.ok(!placeUrl({ name: "X Place", city: "Y", lat: 48.8, lng: 2.3 }).includes("/@"));
  // no name -> last resort is the pin; nothing usable -> plain Maps
  assert.equal(placeUrl({ lat: 3.1, lng: 101.7 }), "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("3.1,101.7"));
  assert.equal(placeUrl({}), "https://www.google.com/maps/search/");
});

test("hostile or odd characters are neutralised", () => {
  const u = placeUrl({ name: 'Bad|Name"><script>alert(1)</script>', city: "A\nB", lat: 3.1, lng: 101.7 });
  assert.ok(!/[<>"|\n ]/.test(u), u);
  assert.ok(!decodeURIComponent(u).includes("|"));
  assert.ok(placeQuery({ name: "x".repeat(10), city: "y" }).length < 60);
});

test("route link: stops are named, 9-waypoint cap kept, coordinate fallback per stop", () => {
  const s = (i, o = {}) => ({ name: "Place " + i, city: "Ipoh", lat: 4.5 + i / 100, lng: 101, ...o });
  assert.match(mapsUrl([s(0)]), /^https:\/\/www\.google\.com\/maps\/search\/Place%200%2C%20Ipoh%2C%20Malaysia\/@/);
  const r = mapsUrl([s(0), s(1), s(2)]);
  const q = new URLSearchParams(r.url.split("?")[1]);
  assert.equal(q.get("origin"), "Place 0, Ipoh, Malaysia");
  assert.equal(q.get("destination"), "Place 2, Ipoh, Malaysia");
  assert.equal(q.get("waypoints"), "Place 1, Ipoh, Malaysia");
  const long = mapsUrl(Array.from({ length: 14 }, (_, i) => s(i)));
  assert.equal(long.truncated, true);
  assert.equal(new URLSearchParams(long.url.split("?")[1]).get("waypoints").split("|").length, 9);
  const mixed = new URLSearchParams(mapsUrl([s(0), { lat: 4.6, lng: 101.1 }, s(2)]).url.split("?")[1]);
  assert.equal(mixed.get("waypoints"), "4.6,101.1", "a stop with no name still routes by its pin");
  assert.equal(mapsUrl([]), null);
  assert.equal(stopText({}), "");
});

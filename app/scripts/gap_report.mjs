// Data gap report (READ-ONLY: changes nothing). Finds where the places data is thin or looks wrong, so additions can be targeted.
// Usage (from app/):
//   npx wrangler d1 execute DB --local --json --command "SELECT id,name_en AS name,region,city,lat,lng,categories,confidence,transit_name FROM attractions" > att.json
//   npx wrangler d1 execute DB --local --json --command "SELECT id,name,region,city,lat,lng,halal_status,vegetarian_options AS veg,confidence FROM restaurants" > res.json
//   node scripts/gap_report.mjs att.json res.json docs/DATA_GAPS.md
// Checks: (A) sights with no restaurant within the planner's 60 km meal radius (all / halal / vegetarian / both);
// (B) states where the halal or vegetarian filters leave fewer than 3 restaurants; (C) coordinates outside the place's own state
// (Natural Earth shapes from public/map-my.js); (D) places far from the others of the same city; (E) sights without transit; (F) halal unknown.
import fs from "node:fs";
import { PATHS, PROJ } from "../public/map-my.js";
import { REGIONS } from "../public/regions.js";

const [attFile, resFile, outFile] = process.argv.slice(2);
const rows = (f) => { const j = JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); return (Array.isArray(j) ? j[0] : j).results; };
const att = rows(attFile), res = rows(resFile);
const name = (c) => (REGIONS[c]?.name || c).replace(/ \(.*\)$/, "");

const R = 6371, rad = (x) => (x * Math.PI) / 180;
const km = (a, b) => { const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const halalOk = (r) => r.halal_status !== "non_halal"; // the same rule as the app (it also drops places with a pork dish on the menu)
const vegOk = (r) => !!r.veg;
const RADIUS = 60, WIDE = 150;

// ---------------------------------------------------------------- (A) meals near each sight
const near = (a, ok, radius) => res.filter((r) => r.region === a.region && ok(r) && km(a, r) <= radius);
const nearest = (a, ok) => res.filter((r) => r.region === a.region && ok(r)).map((r) => ({ r, d: km(a, r) })).sort((x, y) => x.d - y.d)[0];
const FILTERS = [["any", () => true], ["halal", halalOk], ["vegetarian", vegOk], ["halal + vegetarian", (r) => halalOk(r) && vegOk(r)]];
const mealGaps = [];
for (const a of att) {
  const counts = FILTERS.map(([, f]) => near(a, f, RADIUS).length);
  if (counts.some((n) => n === 0)) mealGaps.push({ a, counts, nearestAny: nearest(a, () => true) });
}

// ---------------------------------------------------------------- (B) filters per state
const states = Object.keys(REGIONS);
const perState = states.map((s) => {
  const rs = res.filter((r) => r.region === s);
  return { s, att: att.filter((a) => a.region === s).length, all: rs.length, halal: rs.filter(halalOk).length, veg: rs.filter(vegOk).length, both: rs.filter((r) => halalOk(r) && vegOk(r)).length,
    certified: rs.filter((r) => r.halal_status === "jakim_certified").length, unknown: rs.filter((r) => r.halal_status === "unknown").length,
    transit: att.filter((a) => a.region === s && a.transit_name).length };
});

// ---------------------------------------------------------------- (C) inside the right state?
const project = (lat, lng) => (lng >= PROJ.eastSplitLng
  ? [PROJ.penRight + PROJ.gap + (lng - PROJ.eastLng0) * PROJ.scale, PROJ.penMidY + (PROJ.eastMidLat - lat) * PROJ.scale]
  : [(lng - PROJ.penLng0) * PROJ.scale * PROJ.zoom, (PROJ.penLat0 - lat) * PROJ.scale * PROJ.zoom]);
const unitsPerKm = (lng) => (lng >= PROJ.eastSplitLng ? PROJ.scale : PROJ.scale * PROJ.zoom) / 111;
const rings = Object.fromEntries(Object.entries(PATHS).map(([c, p]) => {
  const out = []; let cur = null;
  for (const m of p.d.matchAll(/([MLZ])\s*([-\d.]+)?[\s,]*([-\d.]+)?/g)) {
    if (m[1] === "M") { cur = [[+m[2], +m[3]]]; out.push(cur); } else if (m[1] === "L") cur.push([+m[2], +m[3]]);
  }
  return [c, out];
}));
const inRing = ([x, y], ring) => { let inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
const inState = (pt, c) => (rings[c] || []).some((r) => inRing(pt, r));
const segDist = ([px, py], [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0; return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); };
const edgeDist = (pt, c) => Math.min(...(rings[c] || []).flatMap((r) => r.map((p, i) => segDist(pt, p, r[(i + 1) % r.length]))));
const placeFlags = [];
for (const [kind, list] of [["sight", att], ["restaurant", res]]) for (const p of list) {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) { placeFlags.push({ kind, p, why: "no coordinates" }); continue; }
  const pt = project(p.lat, p.lng);
  if (inState(pt, p.region)) continue;
  const other = Object.keys(rings).find((c) => c !== p.region && inState(pt, c));
  const off = edgeDist(pt, p.region) / unitsPerKm(p.lng);
  // the shapes are simplified: a coastal or island place can sit just outside; only a clear miss is reported
  if (other) placeFlags.push({ kind, p, why: `inside ${name(other)}, ${off.toFixed(0)} km from ${name(p.region)}` });
  else if (off > 8) placeFlags.push({ kind, p, why: `${off.toFixed(0)} km outside ${name(p.region)} (sea or another country)` });
}

// ---------------------------------------------------------------- (D) far from the rest of its city
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const byCity = new Map();
for (const [kind, list] of [["sight", att], ["restaurant", res]]) for (const p of list) {
  if (!p.city || !Number.isFinite(p.lat)) continue;
  const k = p.region + "|" + p.city.toLowerCase().trim(); if (!byCity.has(k)) byCity.set(k, []); byCity.get(k).push({ kind, p });
}
const cityFlags = [];
for (const [, xs] of byCity) {
  if (xs.length < 3) continue;
  const c = { lat: median(xs.map((x) => x.p.lat)), lng: median(xs.map((x) => x.p.lng)) };
  for (const x of xs) { const d = km(c, x.p); if (d > 25) cityFlags.push({ ...x, d }); }
}

// ---------------------------------------------------------------- (E) duplicates: the same name twice (places side by side are normal in old towns and malls, so distance alone is not used)
const norm = (x) => String(x).toLowerCase().replace(/(.*?)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const dupes = [];
for (const [kind, list] of [["sight", att], ["restaurant", res]]) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
  const a = list[i], b = list[j];
  if (norm(a.name) === norm(b.name)) dupes.push({ kind, a, b, why: `same name, ${km(a, b).toFixed(1)} km apart` });
}

// ---------------------------------------------------------------- report
const L = [];
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
L.push("# Data gap report", "", `Generated ${today} by \`scripts/gap_report.mjs\` from the local database (read-only). ${att.length} sights, ${res.length} restaurants.`, "");
L.push("## Summary", "");
const zeroAny = mealGaps.filter((g) => g.counts[0] === 0);
L.push(`- **Sights with no restaurant at all within ${RADIUS} km** (the planner's meal radius): ${zeroAny.length}.`);
FILTERS.slice(1).forEach(([label], i) => L.push(`- Sights with no **${label}** restaurant within ${RADIUS} km: ${mealGaps.filter((g) => g.counts[i + 1] === 0).length}.`));
L.push(`- **States where a filter leaves fewer than 3 restaurants:** ${perState.filter((x) => x.halal < 3 || x.veg < 3 || x.both < 3).map((x) => name(x.s)).join(", ") || "none"}.`);
L.push(`- **Coordinates outside the place's own state:** ${placeFlags.length}.`);
L.push(`- **Places more than 25 km from the rest of their city:** ${cityFlags.length}.`);
L.push(`- **Possible duplicates:** ${dupes.length}.`);
L.push(`- **Sights without transit info:** ${att.filter((a) => !a.transit_name).length} of ${att.length}.`);
L.push(`- **Restaurants with halal status unknown:** ${res.filter((r) => r.halal_status === "unknown").length} of ${res.length} (JAKIM-certified: ${res.filter((r) => r.halal_status === "jakim_certified").length}).`, "");

L.push("## A. Sights with a meal gap (no restaurant within 60 km)", "", "Counts are restaurants in the same state within 60 km: any / halal / vegetarian / halal + vegetarian. The nearest restaurant is what the planner now offers as \"far\" (up to 150 km).", "");
L.push("| State | Sight | City | Any | Halal | Veg | Both | Nearest restaurant (any) |", "|---|---|---|---|---|---|---|---|");
for (const g of mealGaps.sort((x, y) => x.a.region.localeCompare(y.a.region) || x.counts[0] - y.counts[0])) {
  const n = g.nearestAny ? `${g.nearestAny.r.name} (${g.nearestAny.d.toFixed(0)} km)` : "none in the state";
  L.push(`| ${name(g.a.region)} | ${g.a.name} | ${g.a.city || ""} | ${g.counts.join(" | ")} | ${n} |`);
}
L.push("", "## B. Per state", "", "| State | Sights | Restaurants | Halal-filter | Vegetarian | Halal + veg | JAKIM | Halal unknown | Sights with transit |", "|---|---|---|---|---|---|---|---|---|");
for (const x of perState) { const w = (n) => (n < 3 ? `**${n}**` : String(n)); L.push(`| ${name(x.s)} | ${x.att} | ${x.all} | ${w(x.halal)} | ${w(x.veg)} | ${w(x.both)} | ${x.certified} | ${x.unknown} | ${x.transit} |`); }
L.push("", "Bold: fewer than 3, so a user with that need gets almost nothing in that state.", "");
L.push("## C. Coordinates outside the place's own state", "", "Checked against the simplified Natural Earth state shapes; coastal places up to 8 km off are not listed.", "");
if (placeFlags.length) { L.push("| Kind | Name | State | City | Lat, lng | Problem |", "|---|---|---|---|---|---|"); for (const f of placeFlags) L.push(`| ${f.kind} | ${f.p.name} | ${name(f.p.region)} | ${f.p.city || ""} | ${f.p.lat}, ${f.p.lng} | ${f.why} |`); } else L.push("None.");
L.push("", "## D. Far from the rest of their city (more than 25 km from the city's median point)", "", "Either the city name or the coordinates are probably wrong.", "");
if (cityFlags.length) { L.push("| Kind | Name | State | City | Distance |", "|---|---|---|---|---|"); for (const f of cityFlags.sort((a, b) => b.d - a.d)) L.push(`| ${f.kind} | ${f.p.name} | ${name(f.p.region)} | ${f.p.city} | ${f.d.toFixed(0)} km |`); } else L.push("None.");
L.push("", "## E. Possible duplicates", "", "The same place twice can appear twice in one plan. Two different places can share a name (check the distance).", "");
if (dupes.length) { L.push("| Kind | First | Second | Why |", "|---|---|---|---|"); for (const d of dupes) L.push(`| ${d.kind} | ${d.a.name} (${d.a.id}, ${name(d.a.region)}) | ${d.b.name} (${d.b.id}, ${name(d.b.region)}) | ${d.why} |`); } else L.push("None.");
L.push("");
fs.writeFileSync(outFile, L.join("\n"));
console.log(L.slice(0, 14).join("\n"));

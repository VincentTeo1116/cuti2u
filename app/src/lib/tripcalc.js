// Pure trip calculations (no database, no network): route order, day split, Maps link, budget, safety badges.
// Kept separate so every rule can be unit-tested. R21 badges, R22 route, R23 budget.
import { hav } from "./retrieve.js";
import { placeUrl, stopText } from "../../public/maps.js"; // one link builder for the pages and the Worker
const r1 = (x) => Math.round(x * 10) / 10;

// ---- R21: safety badges. Text is always present (never colour alone); an unknown fact is never treated as safe. ----
export function badgesFor(profile, place) {
  const p = profile || {};
  if (!place) return [{ code: "unavailable", text: "No longer in our data" }];
  const out = [];
  if (place.type === "restaurant") {
    if (p.halal) {
      if (place.halal_status === "non_halal") out.push({ code: "non_halal", text: "Not halal" });
      else if (place.halal_status === "pork_free") out.push({ code: "halal_uncertified", text: "Pork-free, not certified halal" });
      else if (place.halal_status !== "jakim_certified" && place.halal_status !== "muslim_owned") out.push({ code: "halal_unverified", text: "Halal not verified" });
    }
    const mine = Array.isArray(p.allergens) ? p.allergens : [];
    for (const a of mine) if ((place.allergens || []).includes(a)) out.push({ code: "allergen_" + a, text: "Contains " + a.replace("_", " ") });
  }
  return out;
}

// ---- R23: budget estimate. A missing price is counted as unknown, never as zero. ----
export function budgetOf(entries) {
  let min = 0, max = 0, priced = 0, unknown = 0;
  for (const e of entries) {
    const pr = e.place?.price;
    if (pr && Number.isFinite(pr.min) && Number.isFinite(pr.max)) { min += pr.min; max += pr.max; priced++; } else unknown++;
  }
  return { currency: "MYR", min: Math.round(min), max: Math.round(max), priced, unknown, note: "Rough estimate per person. Places with no price in our data are not counted." };
}

// ---- R22/R35: Google Maps link for one day's stops. Stops are searched by name + city (see public/maps.js), coordinates only as a last resort. ----
export function mapsUrl(stops) {
  if (!stops.length) return null;
  if (stops.length === 1) return placeUrl(stops[0]);
  const middle = stops.slice(1, -1);
  const used = middle.slice(0, 9); // Google accepts at most 9 waypoints
  const q = ["api=1", "origin=" + encodeURIComponent(stopText(stops[0])), "destination=" + encodeURIComponent(stopText(stops.at(-1)))];
  if (used.length) q.push("waypoints=" + encodeURIComponent(used.map(stopText).join("|")));
  return { url: "https://www.google.com/maps/dir/?" + q.join("&"), truncated: middle.length > used.length };
}

// ---- R22: nearest-neighbour order, then an even split into days. Nothing is dropped silently: skipped places are returned with a reason. ----
export function planRoute(entries, days = 1, startId = null) {
  const nDays = Math.max(1, Math.min(14, Math.floor(Number(days)) || 1));
  const skipped = [];
  const routable = [];
  for (const e of entries) {
    if (e.visited) { skipped.push({ id: e.id, name: e.place?.name || null, reason: "visited" }); continue; }
    if (!e.place) { skipped.push({ id: e.id, name: null, reason: "unavailable" }); continue; }
    if (!Number.isFinite(e.place.lat) || !Number.isFinite(e.place.lng)) { skipped.push({ id: e.id, name: e.place.name, reason: "no_coordinates" }); continue; }
    routable.push(e);
  }
  if (!routable.length) return { days: [], skipped };

  const pool = [...routable];
  let cur = pool.splice(Math.max(0, pool.findIndex((e) => e.id === startId)), 1)[0];
  const ordered = [cur];
  while (pool.length) {
    let best = 0, bd = Infinity;
    pool.forEach((e, i) => { const d = hav(cur.place.lat, cur.place.lng, e.place.lat, e.place.lng); if (d < bd) { bd = d; best = i; } });
    cur = pool.splice(best, 1)[0];
    ordered.push(cur);
  }

  const k = Math.min(nDays, ordered.length);
  const base = Math.floor(ordered.length / k), extra = ordered.length % k;
  const out = [];
  let at = 0;
  for (let d = 0; d < k; d++) {
    const size = base + (d < extra ? 1 : 0);
    const chunk = ordered.slice(at, at + size); at += size;
    let km = 0;
    for (let i = 1; i < chunk.length; i++) km += hav(chunk[i - 1].place.lat, chunk[i - 1].place.lng, chunk[i].place.lat, chunk[i].place.lng);
    const stops = chunk.map((e) => ({ trip_place_id: e.id, place_id: e.place.id, type: e.place.type, name: e.place.name, lat: e.place.lat, lng: e.place.lng }));
    const m = mapsUrl(stops);
    out.push({ day: d + 1, stops, distance_km: r1(km), maps_url: m && (m.url || m), maps_truncated: Boolean(m && m.truncated) });
  }
  return { days: out, skipped };
}

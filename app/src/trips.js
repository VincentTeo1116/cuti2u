// Trips (per-trip wishlists): CRUD, add-to-trip with smart default, tiers/visited/day, route plan, budget, badges, share. R17-R25.
// Every trip row is checked against the signed-in owner; a foreign or unknown id is a plain 404.
// A saved place stores only (type, id); name, coordinates, halal status, allergens and price are re-read from our data each time.
import { ApiError, jsonResponse, newId } from "./lib/http.js";
import { memLimit } from "./lib/guard.js";
import { requireUser, csrfOk } from "./auth.js";
import { REGIONS } from "./lib/nlu.js";
import { badgesFor, budgetOf, planRoute } from "./lib/tripcalc.js";
import { hav } from "./lib/retrieve.js";

const ID = /^[a-f0-9]{12}$/;
const PLACE_ID = /^[A-Za-z0-9_.-]{1,64}$/;
const SHARE_ID = /^[A-Za-z0-9]{10}$/;
export const MAX_TRIPS = 20, MAX_PLACES = 60;
const TYPES = ["attraction", "restaurant"];
const TIERS = ["must", "maybe"];

const isDate = (s) => typeof s === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s && s >= "2000-01-01" && s <= "2100-12-31";
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const kinds = (s) => String(s ?? "").split("|").map((x) => x.trim()).filter(Boolean).slice(0, 3);
const price = (a, b) => (num(a) !== null && num(b) !== null ? { min: a, max: b } : null);

async function ownTrip(env, userId, id) {
  if (!ID.test(id)) throw new ApiError(404, "not_found", "Trip not found.");
  const t = await env.DB.prepare("SELECT t.id, t.name, t.region, t.created_at, t.updated_at, m.start_date FROM trips t LEFT JOIN trip_meta m ON m.trip_id = t.id WHERE t.id = ? AND t.user_id = ?").bind(id, userId).first();
  if (!t) throw new ApiError(404, "not_found", "Trip not found.");
  return t;
}
const touch = (env, id) => env.DB.prepare("UPDATE trips SET updated_at = datetime('now') WHERE id = ?").bind(id).run();

// ---- read place facts from our data (never from the client) ----
const marks = (n) => Array(n).fill("?").join(",");
async function loadPlaces(env, refs) {
  const att = [...new Set(refs.filter((r) => r.place_type === "attraction").map((r) => r.place_id))];
  const res = [...new Set(refs.filter((r) => r.place_type === "restaurant").map((r) => r.place_id))];
  const out = new Map();
  if (att.length) {
    const r = await env.DB.prepare(`SELECT id, name_en, city, region, lat, lng, fee_min, fee_max, duration_min, opening_hours, categories, setting, rain_friendly FROM attractions WHERE id IN (${marks(att.length)})`).bind(...att).all();
    for (const x of r.results) out.set("attraction:" + x.id, { kind: kinds(x.categories), id: x.id, type: "attraction", setting: x.setting || null, rain_friendly: !!x.rain_friendly, name: x.name_en, city: x.city, region: x.region, lat: num(x.lat), lng: num(x.lng), price: price(x.fee_min, x.fee_max), halal_status: null, allergens: [], duration_min: x.duration_min ?? null, opening_hours: x.opening_hours ?? null });
  }
  if (res.length) {
    const [r, al] = await Promise.all([
      env.DB.prepare(`SELECT id, name, city, region, lat, lng, price_min, price_max, halal_status, opening_hours, cuisine FROM restaurants WHERE id IN (${marks(res.length)})`).bind(...res).all(),
      env.DB.prepare(`SELECT restaurant_id, allergen FROM restaurant_allergen WHERE restaurant_id IN (${marks(res.length)})`).bind(...res).all(),
    ]);
    const am = new Map();
    for (const a of al.results) am.set(a.restaurant_id, [...(am.get(a.restaurant_id) || []), a.allergen]);
    for (const x of r.results) out.set("restaurant:" + x.id, { kind: kinds(x.cuisine), id: x.id, type: "restaurant", name: x.name, city: x.city, region: x.region, lat: num(x.lat), lng: num(x.lng), price: price(x.price_min, x.price_max), halal_status: x.halal_status ?? "unknown", allergens: am.get(x.id) || [], duration_min: null, opening_hours: x.opening_hours ?? null });
  }
  return out;
}

async function tripEntries(env, trip, profile) {
  // day first, then the position the person dragged to (places never positioned come after, in the order they were added)
  const rows = (await env.DB.prepare("SELECT p.id, p.place_type, p.place_id, p.tier, p.visited, p.day, p.note, p.added_at FROM trip_places p LEFT JOIN trip_order o ON o.entry_id = p.id WHERE p.trip_id = ? ORDER BY COALESCE(p.day, 999), COALESCE(o.pos, 1000000), p.added_at, p.rowid").bind(trip.id).all()).results;
  const facts = await loadPlaces(env, rows);
  return rows.map((r) => {
    const place = facts.get(r.place_type + ":" + r.place_id) || null;
    return { id: r.id, tier: r.tier, visited: !!r.visited, day: r.day, note: r.note, added_at: r.added_at, place, badges: badgesFor(profile, place) };
  });
}

const placeCount = async (env, tripId) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM trip_places WHERE trip_id = ?").bind(tripId).first())?.n || 0;

async function placeRegion(env, type, id) {
  if (!TYPES.includes(type) || !PLACE_ID.test(String(id))) throw new ApiError(422, "invalid_request", "A valid place type and id are required.");
  const t = type === "attraction" ? "attractions" : "restaurants";
  const r = await env.DB.prepare(`SELECT region FROM ${t} WHERE id = ?`).bind(id).first();
  if (!r) throw new ApiError(404, "place_not_found", "That place is not in our data.");
  return r.region;
}

// ---- chat context (R24): a short, validated summary of one of the user's trips, names only ----
export async function tripContext(env, userId, tripId) {
  if (typeof tripId !== "string" || !ID.test(tripId)) return null;
  const t = await env.DB.prepare("SELECT t.id, t.name, t.region, m.start_date FROM trips t LEFT JOIN trip_meta m ON m.trip_id = t.id WHERE t.id = ? AND t.user_id = ?").bind(tripId, userId).first();
  if (!t) return null;
  const rows = (await env.DB.prepare("SELECT place_type, place_id, tier, visited, day FROM trip_places WHERE trip_id = ? LIMIT 40").bind(t.id).all()).results;
  const facts = await loadPlaces(env, rows);
  return {
    name: clean(t.name, 60), region: t.region || null, start_date: t.start_date || null,
    places: rows.map((r) => ({ p: facts.get(r.place_type + ":" + r.place_id), r })).filter((x) => x.p)
      .map(({ p, r }) => ({ name: p.name, type: p.type, city: p.city, tier: r.tier, visited: !!r.visited, day: r.day })),
  };
}

export async function handleTripRoute(request, env, path, readBody) {
  const method = request.method;
  const user = await requireUser(request, env);
  // 120 writes/min per person is generous for editing a list; the platform limiter (15/min) is only for anonymous endpoints
  const write = async () => {
    csrfOk(request, env);
    if (!memLimit("trip:" + user.id, 120, 60000)) throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment.", { "Retry-After": "15" });
  };
  if (method === "GET") csrfOk(request, env);
  const parts = path.slice("/api/trips".length).split("/").filter(Boolean); // [] | [id|"suggest"] | [id,"places",pid] | [id,"route"|"share"]

  // /api/trips
  if (parts.length === 0) {
    if (method === "GET") {
      const r = await env.DB.prepare("SELECT t.id, t.name, t.region, t.updated_at, (SELECT start_date FROM trip_meta m WHERE m.trip_id = t.id) AS start_date, (SELECT COUNT(*) FROM trip_places p WHERE p.trip_id = t.id) AS places FROM trips t WHERE t.user_id = ? ORDER BY t.updated_at DESC, t.created_at DESC").bind(user.id).all();
      return jsonResponse({ trips: r.results, limits: { max_trips: MAX_TRIPS, max_places: MAX_PLACES } });
    }
    if (method === "POST") {
      await write();
      const b = await readBody(request);
      const name = clean(b?.name, 60);
      if (!name) throw new ApiError(422, "invalid_request", "Please give the trip a name (1 to 60 characters).");
      let region = b?.region === undefined || b?.region === null ? null : String(b.region);
      if (region !== null && !REGIONS[region]) throw new ApiError(422, "invalid_request", "Unknown region.");
      const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM trips WHERE user_id = ?").bind(user.id).first())?.n || 0;
      if (n >= MAX_TRIPS) throw new ApiError(409, "limit_reached", `You can have at most ${MAX_TRIPS} trips. Delete one first.`);
      // Optional: create the trip together with all its places (Save as trip from a chat answer). The order of the list is the order of the trip.
      let startDate = null;
      if (b?.start_date !== undefined && b.start_date !== null) { if (!isDate(b.start_date)) throw new ApiError(422, "invalid_request", "start_date must be a real date like 2027-01-15."); startDate = b.start_date; }
      let valid = [], skipped = 0;
      if (b?.places !== undefined) {
        if (!Array.isArray(b.places) || b.places.length > 200) throw new ApiError(422, "invalid_request", "places must be a list of at most 200 items.");
        const seen = new Set(), cand = [];
        for (const p of b.places) {
          const day = p?.day === undefined || p?.day === null ? null : p.day;
          if (!p || !TYPES.includes(p.type) || !PLACE_ID.test(String(p.place_id)) || (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 14))) { skipped++; continue; }
          const key = p.type + ":" + p.place_id;
          if (seen.has(key)) { skipped++; continue; }
          seen.add(key); cand.push({ type: p.type, place_id: String(p.place_id), day });
        }
        const found = new Map(); // "type:id" -> region, read from our data (never trusted from the client)
        for (const [type, table] of [["attraction", "attractions"], ["restaurant", "restaurants"]]) {
          const ids = cand.filter((c) => c.type === type).map((c) => c.place_id);
          if (ids.length) for (const r of (await env.DB.prepare(`SELECT id, region FROM ${table} WHERE id IN (${marks(ids.length)})`).bind(...ids).all()).results) found.set(type + ":" + r.id, r.region);
        }
        for (const c of cand) { if (found.has(c.type + ":" + c.place_id)) valid.push({ ...c, region: found.get(c.type + ":" + c.place_id) }); else skipped++; }
        if (valid.length > MAX_PLACES) { skipped += valid.length - MAX_PLACES; valid = valid.slice(0, MAX_PLACES); }
        if (b.places.length && !valid.length) throw new ApiError(422, "invalid_request", "None of those places are in our data.");
        if (!region && valid.length) region = valid[0].region;
      }
      const id = newId();
      const ops = [env.DB.prepare("INSERT INTO trips (id, user_id, name, region) VALUES (?,?,?,?)").bind(id, user.id, name, region)];
      if (startDate) ops.push(env.DB.prepare("INSERT INTO trip_meta (trip_id, start_date) VALUES (?, ?)").bind(id, startDate));
      valid.forEach((p, i) => {
        const eid = newId();
        ops.push(env.DB.prepare("INSERT INTO trip_places (id, trip_id, place_type, place_id, tier, day) VALUES (?,?,?,?, 'must', ?)").bind(eid, id, p.type, p.place_id, p.day));
        ops.push(env.DB.prepare("INSERT INTO trip_order (entry_id, trip_id, pos) VALUES (?,?,?)").bind(eid, id, i + 1));
      });
      await env.DB.batch(ops);
      return jsonResponse({ trip: { id, name, region, places: valid.length, start_date: startDate }, saved: valid.length, skipped }, 201);
    }
    throw new ApiError(405, "method_not_allowed", "Use GET or POST.", { Allow: "GET, POST" });
  }

  // /api/trips/suggest?type=restaurant&id=...  (R17 smart default)
  if (parts[0] === "suggest" && parts.length === 1) {
    if (method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET.", { Allow: "GET" });
    const u = new URL(request.url);
    const type = u.searchParams.get("type"), pid = u.searchParams.get("id");
    const region = await placeRegion(env, type, pid);
    const trips = (await env.DB.prepare("SELECT id, name, region FROM trips WHERE user_id = ? ORDER BY updated_at DESC").bind(user.id).all()).results;
    const inTrips = (await env.DB.prepare("SELECT DISTINCT trip_id FROM trip_places WHERE place_type = ? AND place_id = ? AND trip_id IN (SELECT id FROM trips WHERE user_id = ?)").bind(type, pid, user.id).all()).results.map((x) => x.trip_id);
    const match = trips.find((t) => t.region === region && !inTrips.includes(t.id)) || null;
    return jsonResponse({
      region, region_name: REGIONS[region] || region,
      suggested_trip_id: match ? match.id : null,
      new_trip_name: `${REGIONS[region] || region} trip`,
      already_in_trip_ids: inTrips,
      trips: trips.map((t) => ({ id: t.id, name: t.name, region: t.region })),
    });
  }

  const trip = await ownTrip(env, user.id, parts[0]);

  // /api/trips/:id
  if (parts.length === 1) {
    if (method === "GET") {
      const entries = await tripEntries(env, trip, user.profile);
      return jsonResponse({
        trip: { id: trip.id, name: trip.name, region: trip.region, start_date: trip.start_date || null, created_at: trip.created_at, updated_at: trip.updated_at },
        places: entries, budget: budgetOf(entries),
        warnings: entries.filter((e) => e.badges.length).length,
      });
    }
    if (method === "PATCH") {
      await write();
      const b = await readBody(request);
      const hasName = b?.name !== undefined, hasDate = b?.start_date !== undefined;
      if (!hasName && !hasDate) throw new ApiError(422, "invalid_request", "Nothing to update.");
      let name = trip.name, start = trip.start_date || null;
      if (hasName) { name = clean(b.name, 60); if (!name) throw new ApiError(422, "invalid_request", "Please give the trip a name (1 to 60 characters)."); }
      if (hasDate) { if (b.start_date !== null && !isDate(b.start_date)) throw new ApiError(422, "invalid_request", "start_date must be a real date like 2027-01-15, or null."); start = b.start_date; }
      const ops = [env.DB.prepare("UPDATE trips SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(name, trip.id)];
      if (hasDate) ops.push(start === null ? env.DB.prepare("DELETE FROM trip_meta WHERE trip_id = ?").bind(trip.id) : env.DB.prepare("INSERT INTO trip_meta (trip_id, start_date) VALUES (?, ?) ON CONFLICT(trip_id) DO UPDATE SET start_date = excluded.start_date").bind(trip.id, start));
      await env.DB.batch(ops);
      return jsonResponse({ trip: { id: trip.id, name, start_date: start } });
    }
    if (method === "DELETE") {
      await write();
      await env.DB.batch([env.DB.prepare("DELETE FROM trip_order WHERE trip_id = ?").bind(trip.id), env.DB.prepare("DELETE FROM trip_meta WHERE trip_id = ?").bind(trip.id), env.DB.prepare("DELETE FROM trip_places WHERE trip_id = ?").bind(trip.id), env.DB.prepare("DELETE FROM trips WHERE id = ?").bind(trip.id)]);
      return jsonResponse({ ok: true });
    }
    throw new ApiError(405, "method_not_allowed", "Use GET, PATCH or DELETE.", { Allow: "GET, PATCH, DELETE" });
  }

  // /api/trips/:id/places  and  /api/trips/:id/places/:pid
  if (parts[1] === "places") {
    if (parts.length === 2) {
      if (method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
      await write();
      const b = await readBody(request);
      const region = await placeRegion(env, b?.type, b?.place_id);
      const tier = b?.tier === undefined ? "must" : b.tier;
      if (!TIERS.includes(tier)) throw new ApiError(422, "invalid_request", "tier must be must or maybe.");
      if ((await placeCount(env, trip.id)) >= MAX_PLACES) throw new ApiError(409, "limit_reached", `A trip can hold at most ${MAX_PLACES} places.`);
      const id = newId();
      try {
        await env.DB.prepare("INSERT INTO trip_places (id, trip_id, place_type, place_id, tier) VALUES (?,?,?,?,?)").bind(id, trip.id, b.type, b.place_id, tier).run();
      } catch (e) {
        if (/UNIQUE/i.test(String(e?.message))) throw new ApiError(409, "duplicate", "That place is already in this trip.");
        throw e;
      }
      if (!trip.region) await env.DB.prepare("UPDATE trips SET region = ? WHERE id = ?").bind(region, trip.id).run();
      await touch(env, trip.id);
      return jsonResponse({ ok: true, entry_id: id, trip: { id: trip.id, name: trip.name } }, 201);
    }
    // GET /api/trips/:id/places/:pid/alternatives  (swap a stop): same type and state, not already in this trip, passes the person's halal/allergy profile
    if (parts.length === 4 && ID.test(parts[2]) && parts[3] === "alternatives") {
      if (method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET.", { Allow: "GET" });
      const cur = await env.DB.prepare("SELECT id, place_type, place_id FROM trip_places WHERE id = ? AND trip_id = ?").bind(parts[2], trip.id).first();
      if (!cur) throw new ApiError(404, "not_found", "That place is not in this trip.");
      const here = (await loadPlaces(env, [cur])).get(cur.place_type + ":" + cur.place_id);
      if (!here) throw new ApiError(404, "place_not_found", "That place is no longer in our data.");
      const table = cur.place_type === "attraction" ? "attractions" : "restaurants";
      const rows = (await env.DB.prepare(`SELECT id FROM ${table} WHERE region = ? AND id NOT IN (SELECT place_id FROM trip_places WHERE trip_id = ? AND place_type = ?) LIMIT 80`).bind(here.region, trip.id, cur.place_type).all()).results;
      const facts = await loadPlaces(env, rows.map((r) => ({ place_type: cur.place_type, place_id: r.id })));
      const km = (p) => (here.lat !== null && p.lat !== null ? hav(here.lat, here.lng, p.lat, p.lng) : 9999);
      const shared = (p) => p.kind.filter((k) => here.kind.includes(k)).length;
      const list = [...facts.values()].filter((p) => !badgesFor(user.profile, p).length)
        .sort((a, b) => shared(b) - shared(a) || km(a) - km(b)).slice(0, 5)
        .map((p) => ({ id: p.id, type: p.type, name: p.name, city: p.city, kind: p.kind, price: p.price, halal_status: p.halal_status, km: km(p) === 9999 ? null : Math.round(km(p) * 10) / 10 }));
      return jsonResponse({ for: { id: here.id, name: here.name }, alternatives: list });
    }
    if (parts.length === 3 && ID.test(parts[2])) {
      const entry = await env.DB.prepare("SELECT id, place_type, place_id FROM trip_places WHERE id = ? AND trip_id = ?").bind(parts[2], trip.id).first();
      if (!entry) throw new ApiError(404, "not_found", "That place is not in this trip.");
      if (method === "DELETE") {
        await write();
        await env.DB.batch([env.DB.prepare("DELETE FROM trip_order WHERE entry_id = ?").bind(entry.id), env.DB.prepare("DELETE FROM trip_places WHERE id = ?").bind(entry.id)]);
        await touch(env, trip.id);
        return jsonResponse({ ok: true });
      }
      if (method === "PATCH") {
        await write();
        const b = await readBody(request);
        const sets = [], vals = [];
        if (b?.tier !== undefined) { if (!TIERS.includes(b.tier)) throw new ApiError(422, "invalid_request", "tier must be must or maybe."); sets.push("tier = ?"); vals.push(b.tier); }
        if (b?.visited !== undefined) { if (typeof b.visited !== "boolean") throw new ApiError(422, "invalid_request", "visited must be true or false."); sets.push("visited = ?"); vals.push(b.visited ? 1 : 0); }
        if (b?.day !== undefined) {
          if (b.day !== null && !(Number.isInteger(b.day) && b.day >= 1 && b.day <= 14)) throw new ApiError(422, "invalid_request", "day must be 1 to 14, or null.");
          sets.push("day = ?"); vals.push(b.day);
        }
        if (b?.replace_with !== undefined) { // swap this stop for another place of the same type; keeps tier and day, resets visited
          const rid = String(b.replace_with);
          if (!PLACE_ID.test(rid)) throw new ApiError(422, "invalid_request", "A valid place id is required.");
          await placeRegion(env, entry.place_type, rid);
          const dup = await env.DB.prepare("SELECT 1 AS x FROM trip_places WHERE trip_id = ? AND place_type = ? AND place_id = ?").bind(trip.id, entry.place_type, rid).first();
          if (dup) throw new ApiError(409, "duplicate", "That place is already in this trip.");
          sets.push("place_id = ?", "visited = 0", "note = NULL"); vals.push(rid);
        }
        if (b?.note !== undefined && b?.replace_with === undefined) { sets.push("note = ?"); vals.push(b.note === null ? null : clean(b.note, 200)); }
        if (b?.move_to_trip !== undefined) { // move to another of the user's trips
          const dest = await ownTrip(env, user.id, String(b.move_to_trip));
          if (dest.id !== trip.id) {
            if ((await placeCount(env, dest.id)) >= MAX_PLACES) throw new ApiError(409, "limit_reached", `A trip can hold at most ${MAX_PLACES} places.`);
            const dup = await env.DB.prepare("SELECT 1 AS x FROM trip_places WHERE trip_id = ? AND place_type = ? AND place_id = ?").bind(dest.id, entry.place_type, entry.place_id).first();
            if (dup) throw new ApiError(409, "duplicate", "That place is already in the other trip.");
            await env.DB.prepare("DELETE FROM trip_order WHERE entry_id = ?").bind(entry.id).run(); // its position belonged to the old trip
            sets.push("trip_id = ?"); vals.push(dest.id); if (!sets.some((x) => x.startsWith("day"))) sets.push("day = NULL");
            await touch(env, dest.id);
          }
        }
        if (!sets.length) throw new ApiError(422, "invalid_request", "Nothing to update.");
        await env.DB.prepare(`UPDATE trip_places SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, entry.id).run();
        await touch(env, trip.id);
        return jsonResponse({ ok: true });
      }
      throw new ApiError(405, "method_not_allowed", "Use PATCH or DELETE.", { Allow: "PATCH, DELETE" });
    }
    throw new ApiError(404, "not_found", "Not found");
  }

  // PUT /api/trips/:id/order   body {items:[{id, day}]}: the whole trip in its new order (drag and drop, move to another day). Must list every place exactly once.
  if (parts[1] === "order" && parts.length === 2) {
    if (method !== "PUT") throw new ApiError(405, "method_not_allowed", "Use PUT.", { Allow: "PUT" });
    await write();
    const b = await readBody(request);
    const items = b?.items;
    if (!Array.isArray(items) || items.length > MAX_PLACES) throw new ApiError(422, "invalid_request", "items must be a list of {id, day}.");
    for (const it of items) {
      if (!it || typeof it.id !== "string" || !ID.test(it.id)) throw new ApiError(422, "invalid_request", "Each item needs a valid id.");
      if (it.day !== null && it.day !== undefined && !(Number.isInteger(it.day) && it.day >= 1 && it.day <= 14)) throw new ApiError(422, "invalid_request", "day must be 1 to 14, or null.");
    }
    const have = (await env.DB.prepare("SELECT id FROM trip_places WHERE trip_id = ?").bind(trip.id).all()).results.map((r) => r.id).sort();
    const want = items.map((i) => i.id).sort();
    if (have.length !== want.length || have.some((x, i) => x !== want[i])) throw new ApiError(409, "order_mismatch", "The trip changed. Reload it and try again.");
    const ops = [];
    items.forEach((it, i) => {
      ops.push(env.DB.prepare("UPDATE trip_places SET day = ? WHERE id = ? AND trip_id = ?").bind(it.day ?? null, it.id, trip.id));
      ops.push(env.DB.prepare("INSERT INTO trip_order (entry_id, trip_id, pos) VALUES (?,?,?) ON CONFLICT(entry_id) DO UPDATE SET pos = excluded.pos").bind(it.id, trip.id, i + 1));
    });
    if (ops.length) await env.DB.batch(ops);
    await touch(env, trip.id);
    return jsonResponse({ ok: true });
  }

  // /api/trips/:id/route   body {days, include_maybe}
  if (parts[1] === "route" && parts.length === 2) {
    if (method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
    await write();
    const b = await readBody(request);
    const days = b?.days === undefined ? 1 : b.days;
    if (!Number.isInteger(days) || days < 1 || days > 14) throw new ApiError(422, "invalid_request", "days must be a whole number from 1 to 14.");
    const entries = (await tripEntries(env, trip, user.profile)).filter((e) => b?.include_maybe !== false || e.tier === "must");
    const plan = planRoute(entries, days);
    return jsonResponse({ trip: { id: trip.id, name: trip.name }, ...plan, note: "Order is by nearest next stop (straight-line distance), not by traffic or opening hours." });
  }

  // /api/trips/:id/share  (R25)
  if (parts[1] === "share" && parts.length === 2) {
    if (method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
    await write();
    const active = (await env.DB.prepare("SELECT COUNT(*) AS n FROM trip_shares WHERE user_id = ? AND expires_at > datetime('now')").bind(user.id).first())?.n || 0;
    if (active >= 20) throw new ApiError(409, "limit_reached", "You have too many active trip links. Wait for old ones to expire.");
    const entries = await tripEntries(env, trip, { halal: false, allergens: [] }); // never bake one person's safety profile into a public page
    const snap = {
      name: trip.name, region: trip.region ? REGIONS[trip.region] || trip.region : null, start_date: trip.start_date || null,
      places: entries.filter((e) => e.place).map((e) => ({ name: e.place.name, type: e.place.type, city: e.place.city, tier: e.tier, visited: e.visited, day: e.day, halal_status: e.place.halal_status, price: e.place.price, lat: e.place.lat, lng: e.place.lng })),
      budget: budgetOf(entries),
    };
    const id = randomShareId();
    await env.DB.prepare("DELETE FROM trip_shares WHERE expires_at < datetime('now')").run().catch(() => {});
    await env.DB.prepare("INSERT INTO trip_shares (id, user_id, data, expires_at) VALUES (?,?,?,datetime('now','+30 days'))").bind(id, user.id, JSON.stringify(snap)).run();
    return jsonResponse({ id, url: `${new URL(request.url).origin}/t/${id}`, api_url: `${new URL(request.url).origin}/api/trip-share/${id}`, expires_in_days: 30 }, 201);
  }
  throw new ApiError(404, "not_found", "Not found");
}

function randomShareId(n = 10) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => chars[x % chars.length]).join("");
}

// P1: DELETE /api/trip-share/:id, only by the signed-in owner. "Not yours" answers 404 like "no such link".
export async function handleTripShareDelete(request, env, id) {
  csrfOk(request, env);
  const user = await requireUser(request, env);
  const r = SHARE_ID.test(id) ? await env.DB.prepare("DELETE FROM trip_shares WHERE id = ? AND user_id = ?").bind(id, user.id).run() : null;
  if (!r?.meta?.changes) throw new ApiError(404, "not_found", "This trip link does not exist or was already removed.");
  return jsonResponse({ ok: true });
}

// public, read-only, no sign-in (the id is the secret)
export async function handleTripShareGet(id, env) {
  if (!SHARE_ID.test(id)) throw new ApiError(404, "not_found", "This trip link does not exist or has expired.");
  let row;
  try { row = await env.DB.prepare("SELECT data, created_at, expires_at FROM trip_shares WHERE id = ? AND expires_at > datetime('now')").bind(id).first(); }
  catch { throw new ApiError(503, "data_unavailable", "Shared trips are temporarily unavailable.", { "Retry-After": "10" }); }
  if (!row) throw new ApiError(404, "not_found", "This trip link does not exist or has expired.");
  return jsonResponse({ ...JSON.parse(row.data), created_at: row.created_at, expires_at: row.expires_at }, 200, { "X-Robots-Tag": "noindex" });
}

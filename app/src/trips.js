// Trips (per-trip wishlists): CRUD, add-to-trip with smart default, tiers/visited/day, route plan, budget, badges, share. R17-R25.
// Every trip row is checked against the signed-in owner; a foreign or unknown id is a plain 404.
// A saved place stores only (type, id); name, coordinates, halal status, allergens and price are re-read from our data each time.
import { ApiError, jsonResponse, newId } from "./lib/http.js";
import { memLimit } from "./lib/guard.js";
import { requireUser, csrfOk } from "./auth.js";
import { REGIONS } from "./lib/nlu.js";
import { badgesFor, budgetOf, planRoute } from "./lib/tripcalc.js";

const ID = /^[a-f0-9]{12}$/;
const PLACE_ID = /^[A-Za-z0-9_.-]{1,64}$/;
const SHARE_ID = /^[A-Za-z0-9]{10}$/;
export const MAX_TRIPS = 20, MAX_PLACES = 60;
const TYPES = ["attraction", "restaurant"];
const TIERS = ["must", "maybe"];

const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const price = (a, b) => (num(a) !== null && num(b) !== null ? { min: a, max: b } : null);

async function ownTrip(env, userId, id) {
  if (!ID.test(id)) throw new ApiError(404, "not_found", "Trip not found.");
  const t = await env.DB.prepare("SELECT id, name, region, created_at, updated_at FROM trips WHERE id = ? AND user_id = ?").bind(id, userId).first();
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
    const r = await env.DB.prepare(`SELECT id, name_en, city, region, lat, lng, fee_min, fee_max, duration_min, opening_hours FROM attractions WHERE id IN (${marks(att.length)})`).bind(...att).all();
    for (const x of r.results) out.set("attraction:" + x.id, { id: x.id, type: "attraction", name: x.name_en, city: x.city, region: x.region, lat: num(x.lat), lng: num(x.lng), price: price(x.fee_min, x.fee_max), halal_status: null, allergens: [], duration_min: x.duration_min ?? null, opening_hours: x.opening_hours ?? null });
  }
  if (res.length) {
    const [r, al] = await Promise.all([
      env.DB.prepare(`SELECT id, name, city, region, lat, lng, price_min, price_max, halal_status, opening_hours FROM restaurants WHERE id IN (${marks(res.length)})`).bind(...res).all(),
      env.DB.prepare(`SELECT restaurant_id, allergen FROM restaurant_allergen WHERE restaurant_id IN (${marks(res.length)})`).bind(...res).all(),
    ]);
    const am = new Map();
    for (const a of al.results) am.set(a.restaurant_id, [...(am.get(a.restaurant_id) || []), a.allergen]);
    for (const x of r.results) out.set("restaurant:" + x.id, { id: x.id, type: "restaurant", name: x.name, city: x.city, region: x.region, lat: num(x.lat), lng: num(x.lng), price: price(x.price_min, x.price_max), halal_status: x.halal_status ?? "unknown", allergens: am.get(x.id) || [], duration_min: null, opening_hours: x.opening_hours ?? null });
  }
  return out;
}

async function tripEntries(env, trip, profile) {
  const rows = (await env.DB.prepare("SELECT id, place_type, place_id, tier, visited, day, note, added_at FROM trip_places WHERE trip_id = ? ORDER BY added_at, id").bind(trip.id).all()).results;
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
  const t = await env.DB.prepare("SELECT id, name, region FROM trips WHERE id = ? AND user_id = ?").bind(tripId, userId).first();
  if (!t) return null;
  const rows = (await env.DB.prepare("SELECT place_type, place_id, tier, visited, day FROM trip_places WHERE trip_id = ? LIMIT 40").bind(t.id).all()).results;
  const facts = await loadPlaces(env, rows);
  return {
    name: clean(t.name, 60), region: t.region || null,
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
      const r = await env.DB.prepare("SELECT t.id, t.name, t.region, t.updated_at, (SELECT COUNT(*) FROM trip_places p WHERE p.trip_id = t.id) AS places FROM trips t WHERE t.user_id = ? ORDER BY t.updated_at DESC, t.created_at DESC").bind(user.id).all();
      return jsonResponse({ trips: r.results, limits: { max_trips: MAX_TRIPS, max_places: MAX_PLACES } });
    }
    if (method === "POST") {
      await write();
      const b = await readBody(request);
      const name = clean(b?.name, 60);
      if (!name) throw new ApiError(422, "invalid_request", "Please give the trip a name (1 to 60 characters).");
      const region = b?.region === undefined || b?.region === null ? null : String(b.region);
      if (region !== null && !REGIONS[region]) throw new ApiError(422, "invalid_request", "Unknown region.");
      const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM trips WHERE user_id = ?").bind(user.id).first())?.n || 0;
      if (n >= MAX_TRIPS) throw new ApiError(409, "limit_reached", `You can have at most ${MAX_TRIPS} trips. Delete one first.`);
      const id = newId();
      await env.DB.prepare("INSERT INTO trips (id, user_id, name, region) VALUES (?,?,?,?)").bind(id, user.id, name, region).run();
      return jsonResponse({ trip: { id, name, region, places: 0 } }, 201);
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
        trip: { id: trip.id, name: trip.name, region: trip.region, created_at: trip.created_at, updated_at: trip.updated_at },
        places: entries, budget: budgetOf(entries),
        warnings: entries.filter((e) => e.badges.length).length,
      });
    }
    if (method === "PATCH") {
      await write();
      const b = await readBody(request);
      const name = clean(b?.name, 60);
      if (!name) throw new ApiError(422, "invalid_request", "Please give the trip a name (1 to 60 characters).");
      await env.DB.prepare("UPDATE trips SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(name, trip.id).run();
      return jsonResponse({ trip: { id: trip.id, name } });
    }
    if (method === "DELETE") {
      await write();
      await env.DB.batch([env.DB.prepare("DELETE FROM trip_places WHERE trip_id = ?").bind(trip.id), env.DB.prepare("DELETE FROM trips WHERE id = ?").bind(trip.id)]);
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
    if (parts.length === 3 && ID.test(parts[2])) {
      const entry = await env.DB.prepare("SELECT id, place_type, place_id FROM trip_places WHERE id = ? AND trip_id = ?").bind(parts[2], trip.id).first();
      if (!entry) throw new ApiError(404, "not_found", "That place is not in this trip.");
      if (method === "DELETE") {
        await write();
        await env.DB.prepare("DELETE FROM trip_places WHERE id = ?").bind(entry.id).run();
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
        if (b?.note !== undefined) { sets.push("note = ?"); vals.push(b.note === null ? null : clean(b.note, 200)); }
        if (b?.move_to_trip !== undefined) { // move to another of the user's trips
          const dest = await ownTrip(env, user.id, String(b.move_to_trip));
          if (dest.id !== trip.id) {
            if ((await placeCount(env, dest.id)) >= MAX_PLACES) throw new ApiError(409, "limit_reached", `A trip can hold at most ${MAX_PLACES} places.`);
            const dup = await env.DB.prepare("SELECT 1 AS x FROM trip_places WHERE trip_id = ? AND place_type = ? AND place_id = ?").bind(dest.id, entry.place_type, entry.place_id).first();
            if (dup) throw new ApiError(409, "duplicate", "That place is already in the other trip.");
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
      name: trip.name, region: trip.region ? REGIONS[trip.region] || trip.region : null,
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

// public, read-only, no sign-in (the id is the secret)
export async function handleTripShareGet(id, env) {
  if (!SHARE_ID.test(id)) throw new ApiError(404, "not_found", "This trip link does not exist or has expired.");
  let row;
  try { row = await env.DB.prepare("SELECT data, created_at, expires_at FROM trip_shares WHERE id = ? AND expires_at > datetime('now')").bind(id).first(); }
  catch { throw new ApiError(503, "data_unavailable", "Shared trips are temporarily unavailable.", { "Retry-After": "10" }); }
  if (!row) throw new ApiError(404, "not_found", "This trip link does not exist or has expired.");
  return jsonResponse({ ...JSON.parse(row.data), created_at: row.created_at, expires_at: row.expires_at }, 200, { "X-Robots-Tag": "noindex" });
}

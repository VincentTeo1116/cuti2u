// Retrieval: hard SQL filters first (halal, allergens, region), then semantic ranking + rerank.
// Degrades safely: embedding failure -> keyword scoring; rerank failure -> keep similarity order. Filters never degrade.
// Each stage reports to the UI through st.emit (R16); nested calls (meals inside a trip) pass emit=null.
import { embed, rerank } from "./ilmu.js";
import { ApiError } from "./http.js";
import { applyStyle, stopsPerDay } from "./style.js";
import { groupDays, DAY_RADIUS_KM } from "./daygroup.js";
import { carFreeRows, carFreeBoost, access } from "./carfree.js";

const HALAL_OK = ["jakim_certified", "muslim_owned"];
const emit = (st, step, status, data) => (st.emit ? st.emit(step, status, data) : undefined);
const r3 = (x) => Math.round(x * 1000) / 1000;

function b64ToF32(b64) {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return new Float32Array(buf.buffer);
}
function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na * nb) || 1);
}
export function hav(a, b, c, d) {
  const R = 6371, rad = Math.PI / 180;
  const dp = (c - a) * rad, dl = (d - b) * rad;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// keyword score used when embeddings are unavailable
export function lexicalScore(query, text, confidence) {
  const toks = (query.toLowerCase().match(/[a-z]{3,}|[㐀-鿿]/g) || []);
  const t = text.toLowerCase();
  let s = 0;
  for (const w of new Set(toks)) if (t.includes(w)) s += 1;
  return s + (confidence === "high" ? 0.5 : confidence === "medium" ? 0.2 : 0);
}

// returns "semantic" or "keyword"
async function score(env, query, rows, textOf, st) {
  let qv = null;
  if (rows.some((r) => r.emb)) {
    try { qv = await embed(env, query, st.opts); } catch { st.degraded.add("keyword_search"); }
  } else st.degraded.add("keyword_search");
  for (const r of rows) r.score = qv && r.emb ? cosine(qv, b64ToF32(r.emb)) : lexicalScore(query, textOf(r), r.confidence);
  rows.sort((a, b) => b.score - a.score);
  return qv ? "semantic" : "keyword";
}

// returns { picked, method } and sets r.rr (relevance score) on the picked rows
async function rank(env, query, top, docOf, n, st) {
  if (top.length <= 1) return { picked: top.slice(0, n), method: "skipped" };
  try {
    const rr = await rerank(env, query, top.map(docOf), n, st.opts);
    const picked = [];
    for (const x of rr) if (top[x.index]) { top[x.index].rr = x.relevance_score; picked.push(top[x.index]); }
    return { picked, method: "ai" };
  } catch {
    st.degraded.add("no_rerank");
    return { picked: top.slice(0, n), method: "similarity_order" };
  }
}

const dbFail = () => { throw new ApiError(503, "data_unavailable", "Place data is temporarily unavailable.", { "Retry-After": "5" }); };

const RELAXED_TEXT = { price: "widened: no price limit", categories: "widened: any kind of place", car_free: "widened: not only near public transport", near_me: "widened: the whole state" };
const describeFilters = (q, extra = []) => [
  ...(q.relaxed || []).map((r) => (r.what === "region" ? `widened: nearby state ${r.to} (nothing in ${r.from})` : RELAXED_TEXT[r.what])),
  q.region && `region = ${q.region}`,
  q.halal_required && "halal required (no pork dishes, not non-halal)",
  ...(q.avoid_allergens || []).map((a) => `no ${a}`),
  q.vegetarian && "vegetarian options",
  q.max_price_tier && `price tier <= ${q.max_price_tier}`,
  q.near_me && "near your location",
  ...extra,
].filter(Boolean);

// ---------------- food ----------------
export async function findFood(env, q, loc, st, limit = 6, exclude = []) {
  await emit(st, "search", "start", { kind: "restaurants" });
  const t0 = Date.now();
  const where = [], args = [];
  if (exclude.length) { where.push(`id NOT IN (${exclude.map(() => "?").join(",")})`); args.push(...exclude); }
  if (q.region) { where.push("region = ?"); args.push(q.region); }
  if (q.near_me && loc) { // a box around the user first, so the LIMIT below never cuts off the places that are actually near
    const dLat = ((q.radius_km || 15) + 1) / 111, dLng = dLat / Math.max(0.5, Math.cos((loc.lat * Math.PI) / 180));
    where.push("lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?"); args.push(loc.lat - dLat, loc.lat + dLat, loc.lng - dLng, loc.lng + dLng);
  }
  for (const a of q.avoid_allergens) {
    where.push("NOT EXISTS (SELECT 1 FROM restaurant_allergen ra WHERE ra.restaurant_id = restaurants.id AND ra.allergen = ?)");
    args.push(a);
  }
  // safety: a restaurant whose allergens are not known (marked "unknown", e.g. an OpenStreetMap listing without a menu) cannot be shown as safe
  if (q.avoid_allergens.length) where.push("NOT EXISTS (SELECT 1 FROM restaurant_allergen ra WHERE ra.restaurant_id = restaurants.id AND ra.allergen = 'unknown')");
  if (q.halal_required) {
    // safety: never offer a place serving a pork dish to a halal user, whatever its (possibly wrong) halal label says
    where.push("NOT EXISTS (SELECT 1 FROM restaurant_menu m JOIN dishes d ON d.slug = m.dish_slug WHERE m.restaurant_id = restaurants.id AND d.contains_pork = 1)");
    where.push("halal_status != 'non_halal'");
  }
  if (q.vegetarian) where.push("vegetarian_options = 1");
  if (q.max_price_tier) { where.push("price_tier <= ?"); args.push(q.max_price_tier); }
  let rows, halalNote = null;
  try {
    if (st.faults.has("db")) throw new Error("fault:db");
    rows = (await env.DB.prepare("SELECT * FROM restaurants" + (where.length ? " WHERE " + where.join(" AND ") : "") + " LIMIT 400").bind(...args).all()).results;
  } catch { dbFail(); }
  const afterSql = rows.length;
  if (q.halal_required) {
    const strict = rows.filter((r) => HALAL_OK.includes(r.halal_status));
    if (strict.length >= 3) rows = strict;
    else {
      rows = rows.filter((r) => HALAL_OK.includes(r.halal_status) || r.halal_status === "unknown");
      halalNote = "few_verified_halal";
    }
  }
  if (q.near_me && loc) rows = rows.map((r) => ({ ...r, dist_km: hav(loc.lat, loc.lng, r.lat, r.lng) })).filter((r) => r.dist_km <= (q.radius_km || 15));
  if (!rows.length) {
    await emit(st, "search", "done", { ms: Date.now() - t0, filters: describeFilters(q), sql_rows: afterSql, candidates: 0, method: null, top: [] });
    return { items: [], halalNote };
  }

  const query = q.query_text || "good local food";
  const method = await score(env, query, rows, (r) => `${r.name} ${r.cuisine} ${r.desc_en} ${r.tags}`, st);
  const styled = applyStyle(rows, q.style, "food", method); // reorders rows that already passed every filter
  const top = rows.slice(0, 15);
  await emit(st, "search", "done", {
    ms: Date.now() - t0, query, filters: describeFilters(q), sql_rows: afterSql, candidates: rows.length, method, style_applied: q.style ? styled : null,
    halal_fallback: halalNote === "few_verified_halal",
    top: top.map((r) => ({ name: r.name, score: r3(r.score), halal: r.halal_status })),
  });

  await emit(st, "rerank", "start", { model: env.RERANK_MODEL, inputs: top.length });
  const t1 = Date.now();
  const { picked: ranked, method: rrMethod } = await rank(env, query, top, (r) => `${r.name}. ${r.cuisine}. ${r.desc_en}`, limit, st);
  let picked = ranked;
  if (q.halal_required) { // verified halal first, unverified after; relevance order kept inside each group
    const rk = (r) => (r.halal_status === "jakim_certified" ? 0 : r.halal_status === "muslim_owned" ? 1 : 2);
    picked = picked.map((r, i) => ({ r, i })).sort((a, b) => rk(a.r) - rk(b.r) || a.i - b.i).map((x) => x.r);
  }
  await emit(st, "rerank", "done", {
    ms: Date.now() - t1, method: rrMethod, model: rrMethod === "ai" ? env.RERANK_MODEL : null, inputs: top.length,
    results: picked.map((r) => ({ name: r.name, relevance: r.rr != null ? r3(r.rr) : null, before: top.indexOf(r) + 1, halal: r.halal_status })),
    note: q.halal_required ? "Verified-halal places are moved to the top after reranking." : null,
  });

  const ids = picked.map((r) => r.id);
  let menu = [], al = [];
  try {
    const ph = ids.map(() => "?").join(",");
    menu = (await env.DB.prepare(`SELECT restaurant_id, local_name, price_myr FROM restaurant_menu WHERE restaurant_id IN (${ph})`).bind(...ids).all()).results;
    al = (await env.DB.prepare(`SELECT restaurant_id, allergen FROM restaurant_allergen WHERE restaurant_id IN (${ph})`).bind(...ids).all()).results;
  } catch { dbFail(); }
  return {
    halalNote,
    items: picked.map((r) => ({
      type: "restaurant", id: r.id, name: r.name, region: r.region, city: r.city, lat: r.lat, lng: r.lng,
      cuisine: r.cuisine.split("|").filter(Boolean), venue_type: r.venue_type,
      halal_status: r.halal_status, halal_note: r.halal_note, price_tier: r.price_tier, vegetarian_options: !!r.vegetarian_options,
      price_myr: [r.price_min, r.price_max], hours: r.opening_hours, description: r.desc_en,
      dist_km: r.dist_km != null ? Math.round(r.dist_km * 10) / 10 : null,
      transit: r.transit_name ? `${r.transit_name} (${r.transit_type}, ${r.transit_m} m)` : null,
      menu: menu.filter((m) => m.restaurant_id === r.id).map((m) => (m.price_myr != null ? `${m.local_name} RM${m.price_myr}` : m.local_name)),
      allergens_present: al.filter((a) => a.restaurant_id === r.id && a.allergen !== "unknown").map((a) => a.allergen),
      allergens_unknown: al.some((a) => a.restaurant_id === r.id && a.allergen === "unknown"),
      confidence: r.confidence,
    })),
  };
}

// ---------------- trip ----------------
export async function findTrip(env, q, loc, st) {
  await emit(st, "search", "start", { kind: "attractions" });
  const t0 = Date.now();
  const where = [], args = [];
  if (q.region) { where.push("region = ?"); args.push(q.region); }
  let rows;
  try {
    if (st.faults.has("db")) throw new Error("fault:db");
    rows = (await env.DB.prepare("SELECT * FROM attractions" + (where.length ? " WHERE " + where.join(" AND ") : "") + " LIMIT 400").bind(...args).all()).results;
  } catch { dbFail(); }
  const afterSql = rows.length;
  const extra = [];
  if (q.categories?.length) {
    const f = rows.filter((r) => q.categories.some((c) => r.categories.includes("|" + c + "|")));
    if (f.length >= 4) { rows = f; extra.push(`categories: ${q.categories.join(", ")}`); }
  }
  const days = Math.min(Math.max(q.days || 1, 1), q.days_cap || 5); // days_cap: only the multi-state planner asks for more than 5
  const want = Math.min(days * stopsPerDay(q.style), 20);
  let carFree = null;
  if (q.car_free && rows.length) { // no car: near public transport, around the main town on short trips (only when enough places are left)
    carFree = carFreeRows(rows, { region: q.region, days, pinIds: q.pin_ids || [], want, dist: hav });
    rows = carFree.rows; extra.push(...carFree.notes);
  }
  if (!rows.length) {
    await emit(st, "search", "done", { ms: Date.now() - t0, filters: describeFilters(q, extra), sql_rows: afterSql, candidates: 0, method: null, top: [] });
    return { days: [] };
  }
  const query = q.query_text || "top attractions";
  const method = await score(env, query, rows, (r) => `${r.name_en} ${r.name_zh} ${r.categories} ${r.tags} ${r.desc_en}`, st);
  const styled = applyStyle(rows, q.style, "trip", method);
  if (carFree) carFreeBoost(rows, method);
  // (each day is kept inside one area later, by groupDays; a trip may still visit several areas of a large state)
  const top = rows.slice(0, Math.max(want * 2, 12));
  await emit(st, "search", "done", {
    ms: Date.now() - t0, query, filters: describeFilters(q, extra), sql_rows: afterSql, candidates: rows.length, method, style_applied: q.style ? styled : null,
    top: top.map((r) => ({ name: r.name_en, score: r3(r.score) })),
  });

  await emit(st, "rerank", "start", { model: env.RERANK_MODEL, inputs: top.length });
  const t1 = Date.now();
  let { picked: chosen, method: rrMethod } = await rank(env, query, top, (r) => `${r.name_en}. ${r.categories}. ${r.desc_en}`, want, st);
  // places the question names ("Tell me about Zoo Negara") always come first, even if the ranking missed them
  const pins = (q.pin_ids || []).map((id) => rows.find((r) => r.id === id)).filter(Boolean);
  if (pins.length) chosen = [...pins, ...chosen.filter((r) => !pins.includes(r))].slice(0, Math.max(want, pins.length));
  await emit(st, "rerank", "done", {
    ms: Date.now() - t1, method: rrMethod, model: rrMethod === "ai" ? env.RERANK_MODEL : null, inputs: top.length,
    results: chosen.map((r) => ({ name: r.name_en, relevance: r.rr != null ? r3(r.rr) : null, before: top.indexOf(r) + 1 })),
    note: `Stops are grouped by area (within ${DAY_RADIUS_KM} km of each other) into up to ${days} day(s), so a day never mixes far-apart towns; meals are picked near each day.`,
  });

  const dayStops = groupDays(chosen, rows, days, stopsPerDay(q.style), hav, undefined, q.pin_ids || []);
  const plan = [], usedMeals = [];
  const quiet = { ...st, emit: null }; // meals are a sub-step: do not emit separate trace events
  for (let d = 0; d < dayStops.length; d++) {
    const stops = dayStops[d];
    const c = { lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length, lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length };
    let meals = [];
    try {
      // no car: meals a short walk or ride from the stops of that day come first
      if (carFree) meals = (await findFood(env, { ...q, region: q.region || stops[0].region, near_me: true, radius_km: 3, query_text: "local lunch dinner" }, c, quiet, 2, usedMeals)).items;
      if (!meals.length) meals = (await findFood(env, { ...q, region: q.region || stops[0].region, near_me: true, radius_km: 60, query_text: "local lunch dinner" }, c, quiet, 2, usedMeals)).items;
      // nothing within 60 km (e.g. a national park): offer the nearest ones within 150 km, marked as far
      if (!meals.length) meals = (await findFood(env, { ...q, region: q.region || stops[0].region, near_me: true, radius_km: 150, query_text: "local lunch dinner" }, c, quiet, 2, usedMeals)).items.map((m) => ({ ...m, far: true }));
      usedMeals.push(...meals.filter((m) => !m.far).map((m) => m.id)); // a far fallback may still be the nearby choice of a later day
    } catch { /* a day without meal suggestions is better than a failed plan */ }
    plan.push({
      day: d + 1,
      stops: stops.map((r) => ({
        type: "attraction", id: r.id, name: r.name_en, name_local: [r.name_ms, r.name_zh], region: r.region, city: r.city,
        lat: r.lat, lng: r.lng, categories: r.categories.split("|").filter(Boolean), description: r.desc_en,
        history: r.history_note, fee_myr: [r.fee_min, r.fee_max], hours: r.opening_hours, duration_min: r.duration_min,
        best_time: r.best_time, etiquette: r.etiquette, setting: r.setting, rain_friendly: !!r.rain_friendly,
        transit: r.transit_name ? `${r.transit_name} (${r.transit_type}, ${r.transit_m} m)` : null, confidence: r.confidence,
        ...(carFree ? { access: access(r) } : {}),
      })),
      meals,
    });
  }
  return { days: plan, ...(carFree ? { car_free: { no_data: carFree.no_data } } : {}) };
}

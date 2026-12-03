// Multi-state trip planner (R36). The browser sends a validated plan (states, gateways, days, optional dates and budget);
// this module visits the states in the best order, plans each state with the same retrieval as a normal trip (hard halal/allergen filters included),
// numbers the days across the whole trip and adds a deterministic budget estimate. No AI is used here except what findTrip already uses.
import { findTrip } from "./retrieve.js";
import { orderStates, allocateDays, addDays } from "../../public/plan.js";
import { REGIONS } from "../../public/regions.js";
import { GATEWAY } from "../../public/gateways.js";

const n0 = (x) => (Number.isFinite(x) ? x : 0);

// Per-person cost of food + attraction fees. Unknown prices are counted (and said), never guessed.
export function estimateCost(days) {
  let min = 0, max = 0, unknown = 0;
  for (const d of days) {
    for (const s of d.stops) { const f = s.fee_myr; if (Array.isArray(f) && (Number.isFinite(f[0]) || Number.isFinite(f[1]))) { min += n0(f[0]); max += n0(f[1] ?? f[0]); } else unknown++; }
    for (const m of d.meals || []) { const p = m.price_myr; if (Array.isArray(p) && Number.isFinite(p[0])) { min += p[0]; max += n0(p[1] ?? p[0]); } else unknown++; }
  }
  return { min: Math.round(min), max: Math.round(max), unknown };
}
export function budgetStatus(budget, est) {
  if (budget == null) return null;
  if (est.max <= budget) return "within";
  if (est.min <= budget) return "tight";
  return "over";
}

// Smaller copies of the days for the AI prompt (cards keep the full data): keeps the prompt short for a 14-day trip.
export function slimDays(days) {
  const cut = (s, n) => (typeof s === "string" ? s.slice(0, n) : s);
  return days.map((d) => ({
    day: d.day, date: d.date, state: REGIONS[d.region]?.name,
    stops: d.stops.map((s) => ({ name: s.name, city: s.city, categories: s.categories, fee_myr: s.fee_myr, hours: s.hours, duration_min: s.duration_min, best_time: s.best_time, setting: s.setting, rain_friendly: s.rain_friendly, transit: s.transit, note: cut(s.etiquette, 90) })),
    meals: (d.meals || []).map((m) => ({ name: m.name, city: m.city, halal_status: m.halal_status, price_myr: m.price_myr, cuisine: m.cuisine, allergens_present: m.allergens_present, transit: m.transit, vegetarian_options: m.vegetarian_options, dist_km: m.dist_km, ...(m.far ? { far: true } : {}) })),
  }));
}

export async function findPlan(env, q, loc, st, plan) {
  const { order, hops, flights } = orderStates(plan);
  const legs = allocateDays(order, plan.days);
  // the states are independent searches, so run them side by side (traces interleave, results are put back in visiting order)
  const results = await Promise.all(legs.map(async (leg) => {
    const lq = { ...q, region: leg.region, days: leg.days, days_cap: 14, query_text: "top attractions" };
    let days = [];
    try { days = (await findTrip(env, lq, loc, st)).days; } catch (e) { if (e?.status === 503) throw e; }
    return { leg, days };
  }));
  const days = [], legInfo = [];
  for (const { leg, days: got } of results) {
    for (const d of got) days.push({ ...d, region: leg.region });
    // no_attractions: this state returned nothing (none in our data, or none matching the safety filters); said honestly instead of padding the day
    legInfo.push({ region: leg.region, name: REGIONS[leg.region].name, days: leg.days, planned_days: got.length, stops: got.reduce((s, d) => s + d.stops.length, 0), no_attractions: !got.length });
  }
  days.forEach((d, i) => { d.day = i + 1; d.date = plan.start ? addDays(plan.start, i) : null; });
  const cost = estimateCost(days);
  const summary = {
    from: { id: plan.from, name: GATEWAY[plan.from].name }, to: { id: plan.to, name: GATEWAY[plan.to].name },
    order: legInfo, flights, hops, start: plan.start, end: plan.end, days: plan.days, days_planned: days.length, days_defaulted: plan.days_defaulted,
    budget: plan.budget == null ? null : { rm: plan.budget, est_min: cost.min, est_max: cost.max, unknown_prices: cost.unknown, status: budgetStatus(plan.budget, cost), covers: "food and attraction fees per person; NOT hotels, flights or transport" },
    cost: plan.budget == null ? cost : undefined,
  };
  return { days, plan: summary };
}

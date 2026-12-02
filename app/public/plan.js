// Trip planner logic (R36): validation, ordering of states between the arrival and departure gateway, and day allocation.
// PURE (no DOM, no network, no clock: the caller passes "today"), shared by the browser form and the Worker so both apply exactly the same rules.
import { REGIONS } from "./regions.js";
import { GATEWAY } from "./gateways.js";

export const LIMITS = { maxStates: 6, maxDays: 14, minBudget: 30, maxBudget: 100000, horizonDays: 365 };

// Today's date in Malaysia (UTC+8), as YYYY-MM-DD: the same "today" for a visitor abroad and for the server.
export function todayMY(now = Date.now()) { return new Date(now + 8 * 3600e3).toISOString().slice(0, 10); }

// Strict calendar date "YYYY-MM-DD" (rejects 2027-02-30 and any other format). Returns a UTC day number or null.
export function dayNumber(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  const o = new Date(t);
  if (o.getUTCFullYear() !== y || o.getUTCMonth() !== m - 1 || o.getUTCDate() !== d || y < 2000 || y > 2100) return null;
  return t / 86400000;
}
export function addDays(s, n) { return new Date((dayNumber(s) + n) * 86400000).toISOString().slice(0, 10); }

// Whole numbers only. Strings with only digits are accepted (a form field), nothing else (no "1e3", "12abc", "Infinity", "-5").
const toInt = (v) => (typeof v === "number" && Number.isInteger(v) ? v : typeof v === "string" && /^\d{1,9}$/.test(v.trim()) ? Number(v.trim()) : null);

// raw -> { ok, plan, errors:[{field, code}] }. Error codes are stable; the UI translates them (so the server never needs to).
export function validatePlan(raw, { today }) {
  const errors = [];
  const bad = (field, code) => errors.push({ field, code });
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  // states (required)
  let states = [];
  if (!Array.isArray(o.states) || !o.states.length) bad("states", "states_required");
  else {
    states = [...new Set(o.states)];
    if (states.some((s) => typeof s !== "string" || !Object.hasOwn(REGIONS, s))) { bad("states", "states_invalid"); states = []; }
    else if (states.length > LIMITS.maxStates) bad("states", "states_too_many");
  }

  // gateways: arrival required, departure defaults to arrival (a round trip)
  let from = null, to = null;
  if (o.from == null || o.from === "") bad("from", "from_required");
  else if (typeof o.from !== "string" || !Object.hasOwn(GATEWAY, o.from)) bad("from", "from_invalid");
  else from = o.from;
  if (o.to == null || o.to === "") to = from;
  else if (typeof o.to !== "string" || !Object.hasOwn(GATEWAY, o.to)) bad("to", "to_invalid");
  else to = o.to;

  // dates (optional)
  const blank = (v) => v == null || v === "";
  let start = null, end = null, a = null, b = null;
  const tn = dayNumber(today);
  if (!blank(o.start)) {
    a = dayNumber(o.start);
    if (a === null) bad("start", "date_invalid");
    else if (a < tn) bad("start", "start_past");
    else if (a > tn + LIMITS.horizonDays) bad("start", "start_far");
    else start = o.start;
  }
  if (!blank(o.end)) {
    b = dayNumber(o.end);
    if (b === null) bad("end", "date_invalid");
    else if (a === null && blank(o.start)) bad("end", "end_needs_start");
    else if (a !== null && b < a) bad("end", "end_before_start");
    else if (b > tn + LIMITS.horizonDays + LIMITS.maxDays) bad("end", "start_far");
    else end = o.end;
  }

  // days (optional): from the dates when both are set, else typed
  let days = null, days_defaulted = false;
  const typed = blank(o.days) ? null : toInt(o.days);
  if (!blank(o.days) && (typed === null || typed < 1 || typed > LIMITS.maxDays)) bad("days", "days_invalid");
  if (start && end) {
    const n = dayNumber(end) - dayNumber(start) + 1;
    if (n > LIMITS.maxDays) bad("end", "trip_too_long");
    else if (typed !== null && typed !== n) bad("days", "days_mismatch");
    else days = n;
  } else if (typed !== null && typed >= 1 && typed <= LIMITS.maxDays) days = typed;
  if (start && !end && days) end = addDays(start, days - 1);

  // budget (optional): per person, whole trip, RM
  let budget = null;
  if (!blank(o.budget)) {
    const n = toInt(o.budget);
    if (n === null) bad("budget", "budget_invalid");
    else if (n < LIMITS.minBudget) bad("budget", "budget_low");
    else if (n > LIMITS.maxBudget) bad("budget", "budget_high");
    else budget = n;
  }

  if (states.length && days === null && !errors.some((e) => e.field === "days" || e.field === "end")) { days = Math.min(LIMITS.maxDays, Math.max(2, states.length * 2)); days_defaulted = true; }
  if (states.length && days !== null && days < states.length && !errors.some((e) => e.field === "days" || e.field === "end")) bad(start && end ? "end" : "days", "days_lt_states");

  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], plan: { states, from, to, start, end, days, days_defaulted, budget } };
}

const rad = (x) => (x * Math.PI) / 180;
export function km(a, b) { // haversine, [lat,lng] pairs
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function* perms(arr) {
  if (arr.length <= 1) { yield arr; return; }
  for (let i = 0; i < arr.length; i++) for (const rest of perms([...arr.slice(0, i), ...arr.slice(i + 1)])) yield [arr[i], ...rest];
}

// The order that visits every chosen state once, starting at the arrival gateway and ending at the departure gateway.
// Exhaustive search (at most 6! = 720 orders), so the result is the true shortest route under straight-line distance, and deterministic (ties keep the user's order).
// Peninsula and Borneo are over 1,000 km apart, so shortest distance already visits each side in one block; the sea crossings are counted afterwards and reported.
export function orderStates(plan) {
  const g0 = GATEWAY[plan.from], g1 = GATEWAY[plan.to];
  const east = (code) => REGIONS[code].east;
  const pts = (code) => REGIONS[code].center;
  let best = null;
  for (const p of perms(plan.states)) {
    const seq = [{ c: [g0.lat, g0.lng], e: east(g0.region) }, ...p.map((s) => ({ c: pts(s), e: east(s) })), { c: [g1.lat, g1.lng], e: east(g1.region) }];
    let cost = 0, flights = 0;
    for (let i = 1; i < seq.length; i++) {
      cost += km(seq[i - 1].c, seq[i].c);
      if (seq[i - 1].e !== seq[i].e) flights++;
    }
    if (!best || cost < best.cost - 1e-9) best = { order: p, cost, flights };
  }
  // the hops between consecutive stops (arrival gateway, each state, departure gateway) that cross the sea
  const nodes = [{ label: plan.from, region: g0.region }, ...best.order.map((c) => ({ label: c, region: c })), { label: plan.to, region: g1.region }];
  const hops = [];
  for (let k = 1; k < nodes.length; k++) if (east(nodes[k - 1].region) !== east(nodes[k].region)) hops.push({ before: nodes[k - 1].label, after: nodes[k].label, flight: true });
  return { order: best.order, flights: best.flights, hops };
}

// Even split; the extra days go to the first states in the visiting order. Every state gets at least one day (validatePlan guarantees days >= states).
export function allocateDays(order, days) {
  const base = Math.floor(days / order.length), extra = days % order.length;
  return order.map((region, i) => ({ region, days: base + (i < extra ? 1 : 0) }));
}

// One plain-English sentence describing the plan. It is the "message" the chat receives (the server and AI read it), never shown as the user's own words.
export function planSentence(plan, order) {
  const names = order.map((c) => REGIONS[c].name.replace(/ \(.*\)$/, ""));
  const list = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0];
  const arrive = GATEWAY[plan.from].name, leave = GATEWAY[plan.to].name;
  return `Plan a ${plan.days}-day trip through ${list}, arriving at ${arrive}` + (plan.to === plan.from ? " and leaving from the same place." : ` and leaving from ${leave}.`);
}

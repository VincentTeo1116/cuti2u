// Weather for a chat answer: finds the date(s) (planner form start date, or a date written in the message such as "next Friday"), fetches the
// forecast for where each day is spent, moves outdoor places to the driest days (inside one state only) and prepares the facts for the model.
// Never invents weather: no date, no forecast, no data, or a date beyond the forecast window means NO weather claims, only (for far dates) a seasonal note.
import { REGIONS } from "../../public/regions.js";
import { parseWhen, todayMYT, addDaysISO, validISO } from "../../public/when.js";
import { risk, bestWindow, WINDOW_TEXT, wmo, inForecastRange, reorderByWeather, seasonNotes, FORECAST_DAYS } from "../../public/weather.js";
import { fetchForecast, inMalaysia, clampRange } from "./weather.js";

// A forecast the model can read: plain words and numbers, no codes.
export function factFor(w) {
  if (!w) return null;
  const win = bestWindow(w);
  return { summary: wmo(w.code).key, high_c: w.tmax, low_c: w.tmin, rain_chance_percent: w.pop, rain_mm: w.mm, risk: risk(w), driest_part_of_day: win ? WINDOW_TEXT[win] : null };
}

// Returns { days, weather: { state, updated, season, ctx, moved } }. `days` is the (possibly dated, weather-attached, reordered) list for the cards.
export async function applyWeather(env, q, req, days, faults = new Set(), now = Date.now()) {
  const today = todayMYT(now);
  const out = { state: null, updated: null, season: [], ctx: null, moved: [] };
  const isTrip = q.intent === "trip" && Array.isArray(days);
  let when = null;
  if (req.plan?.start) when = { start: req.plan.start, end: req.plan.end || null };
  else when = parseWhen(req.message || "", today);
  const tripStart = !when && validISO(req.tripCtx?.start_date) && req.tripCtx.start_date >= today ? req.tripCtx.start_date : null;

  // ---- 1. trip answer with days: one date per day
  if (isTrip && when) {
    const list = days.map((d, i) => ({ ...d, region: d.region || q.region, date: d.date || addDaysISO(when.start, i) }));
    const inRange = list.filter((d) => inForecastRange(d.date, today));
    out.state = inRange.length ? "ok" : "beyond";
    // one forecast call per distinct spot (0.1 degree is about 11 km); a trip across many spots falls back to the state centres
    const spot = (d) => { const s = d.stops?.find((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng)); const c = s ? [s.lat, s.lng] : REGIONS[d.region]?.center; return c && inMalaysia(c[0], c[1]) ? c : null; };
    let groups = new Map();
    for (const d of inRange) { const c = spot(d); if (!c) continue; const k = c.map((x) => Math.round(x * 10) / 10).join(","); (groups.get(k) || groups.set(k, { c, dates: [] }).get(k)).dates.push(d.date); }
    if (groups.size > 4) { groups = new Map(); for (const d of inRange) { const c = REGIONS[d.region]?.center; if (!c) continue; const k = d.region; (groups.get(k) || groups.set(k, { c, dates: [] }).get(k)).dates.push(d.date); } }
    const forecasts = await Promise.all([...groups.entries()].map(async ([k, g]) => {
      const r = clampRange([...g.dates].sort()[0], [...g.dates].sort().at(-1), today);
      return [k, r ? await fetchForecast(env, { lat: g.c[0], lng: g.c[1], ...r }, faults, now) : null];
    }));
    const byKey = new Map(forecasts);
    let any = false;
    for (const d of list) {
      d.weather = null;
      if (!inForecastRange(d.date, today)) continue;
      const c = spot(d); const key = c && c.map((x) => Math.round(x * 10) / 10).join(",");
      const f = (groups.size && (byKey.get(key) || byKey.get(d.region))) || null;
      const w = f?.days.find((x) => x.date === d.date) || null;
      if (w) { d.weather = w; any = true; out.updated = f.updated; }
    }
    if (inRange.length && !any) out.state = "unavailable";
    let finalDays = list;
    if (any && list.filter((d) => d.weather).length >= 2) { const r = reorderByWeather(list); finalDays = r.days; out.moved = r.moved; }
    const names = finalDays.flatMap((d) => (d.stops || []).map((s) => s.name));
    for (const d of finalDays) out.season.push(...seasonNotes(d.region, d.date, names));
    out.season = [...new Set(out.season)];
    out.ctx = {
      note: "Forecast data for the user's trip days. Days listed with forecast=null have no forecast.",
      days: finalDays.map((d) => ({ day: d.day, date: d.date, state: REGIONS[d.region]?.name, forecast: factFor(d.weather), rearranged_for_weather: !!d.reordered })),
      seasonal_notes: out.season, forecast_window_days: FORECAST_DAYS,
    };
    return { days: finalDays, weather: out };
  }

  // ---- 2. a single date for a food / short question: one forecast at the state centre (never the user's own position)
  const target = when ? when.start : tripStart;
  if (target && q.intent !== "chat" && q.region && REGIONS[q.region] && !isTrip) {
    const c = REGIONS[q.region].center;
    const end = tripStart && !when ? addDaysISO(tripStart, 6) : when?.end || when.start;
    if (inForecastRange(target, today)) {
      const r = clampRange(target, end, today);
      const f = r ? await fetchForecast(env, { lat: c[0], lng: c[1], ...r }, faults, now) : null;
      if (f) { out.state = "ok"; out.updated = f.updated; out.ctx = { note: "Forecast for the date the user mentioned or their saved trip.", state: REGIONS[q.region].name, days: f.days.map((w, i) => ({ date: w.date, forecast: factFor(w) })), forecast_window_days: FORECAST_DAYS }; out.single = f.days[0]; }
      else out.state = "unavailable";
    } else { out.state = "beyond"; out.season = seasonNotes(q.region, target); out.ctx = { note: "The date is beyond the forecast window: give NO forecast.", seasonal_notes: out.season, forecast_window_days: FORECAST_DAYS }; }
    return { days, weather: out };
  }
  return { days, weather: out };
}

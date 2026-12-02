// Weather forecasts from Open-Meteo (free, no key). Only coordinates of a PLACE or STATE CENTRE (rounded to ~1 km) leave our servers; never anything
// about the user or their trip. Results are cached at the edge for 3 hours, so a popular trip does not call the provider again and again.
// Every failure returns null: the caller shows no forecast and says so, never a guess.
import { addDaysISO, todayMYT, validISO } from "../../public/when.js";
import { FORECAST_DAYS } from "../../public/weather.js";

export const BOUNDS = { lat: [0.5, 7.6], lng: [99.4, 119.5] }; // Malaysia with a margin
export const inMalaysia = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= BOUNDS.lat[0] && lat <= BOUNDS.lat[1] && lng >= BOUNDS.lng[0] && lng <= BOUNDS.lng[1];
export const round2 = (x) => Math.round(x * 100) / 100;
const TIMEOUT_MS = 3000;
const CACHE_SECONDS = 10800;

// Turns the provider's reply into our small shape. Missing numbers stay null: they are never turned into zeros.
export function compress(json, dates) {
  const d = json?.daily, h = json?.hourly;
  if (!d || !Array.isArray(d.time)) return null;
  const win = {};
  if (h && Array.isArray(h.time) && Array.isArray(h.precipitation_probability)) {
    h.time.forEach((t, i) => {
      const v = h.precipitation_probability[i]; if (!Number.isFinite(v)) return;
      const date = String(t).slice(0, 10), hr = Number(String(t).slice(11, 13));
      const k = hr >= 6 && hr < 12 ? "am" : hr >= 12 && hr < 18 ? "pm" : hr >= 18 && hr < 22 ? "eve" : null;
      if (!k) return;
      const w = (win[date] ||= {}); w[k] = Math.max(w[k] ?? 0, Math.round(v));
    });
  }
  const num = (a, i, r = 10) => (Array.isArray(a) && Number.isFinite(a[i]) ? Math.round(a[i] * r) / r : null);
  const out = [];
  d.time.forEach((date, i) => {
    if (dates && !dates.includes(date)) return;
    out.push({ date, code: num(d.weather_code, i, 1), tmax: num(d.temperature_2m_max, i), tmin: num(d.temperature_2m_min, i), pop: num(d.precipitation_probability_max, i, 1), mm: num(d.precipitation_sum, i), win: win[date] || null });
  });
  return out;
}

// Deterministic forecast for tests (APP_ENV=test with the fault "weather_fixture"): odd days of the month are stormy afternoons, even days are dry.
export function fixture(dates) {
  return dates.map((date) => {
    const wet = Number(date.slice(8, 10)) % 2 === 1;
    return wet ? { date, code: 95, tmax: 31, tmin: 24, pop: 90, mm: 14, win: { am: 20, pm: 90, eve: 60 } } : { date, code: 1, tmax: 33, tmin: 25, pop: 10, mm: 0, win: { am: 5, pm: 10, eve: 5 } };
  });
}

export function dateList(start, end) { const out = []; for (let d = start; d <= end && out.length < FORECAST_DAYS; d = addDaysISO(d, 1)) out.push(d); return out; }

// start..end are dates inside the forecast window (today .. today+15); the caller clamps. Returns { days, updated, source } or null.
export async function fetchForecast(env, { lat, lng, start, end }, faults = new Set(), now = Date.now()) {
  if (!inMalaysia(lat, lng) || !validISO(start) || !validISO(end) || end < start) return null;
  const dates = dateList(start, end);
  if (faults.has("weather_down")) return null;
  if (env.APP_ENV === "test" && faults.has("weather_fixture")) return { days: fixture(dates), updated: new Date(now).toISOString(), source: "fixture" };
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + round2(lat) + "&longitude=" + round2(lng)
    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&hourly=precipitation_probability"
    + "&timezone=Asia%2FKuala_Lumpur&start_date=" + start + "&end_date=" + end;
  const key = new Request(url);
  try {
    const cache = typeof caches !== "undefined" ? caches.default : null;
    if (cache) { const hit = await cache.match(key); if (hit) { const j = await hit.json(); if (Array.isArray(j.days)) return j; } }
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    let res; try { res = await fetch(url, { signal: ctl.signal, headers: { accept: "application/json" } }); } finally { clearTimeout(timer); }
    if (!res.ok) return null;
    const days = compress(await res.json(), dates);
    if (!days || !days.length) return null;
    const value = { days, updated: new Date(now).toISOString(), source: "Open-Meteo" };
    if (cache) { try { await cache.put(key, new Response(JSON.stringify(value), { headers: { "content-type": "application/json", "cache-control": "public, max-age=" + CACHE_SECONDS } })); } catch { /* cache is optional */ } }
    return value;
  } catch { return null; }
}

// The forecast window for requests: today .. today+15 (MYT). Returns null when the request is entirely outside it.
export function clampRange(start, end, today = todayMYT()) {
  if (!validISO(start) || !validISO(end) || end < start) return null;
  const last = addDaysISO(today, FORECAST_DAYS - 1);
  const s = start < today ? today : start, e = end > last ? last : end;
  return s > last || e < today || e < s ? null : { start: s, end: e };
}

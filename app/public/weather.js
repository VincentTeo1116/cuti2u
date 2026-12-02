// Weather rules shared by the Worker and the pages. PURE: no DOM, no network (the fetching is in src/lib/weather.js).
// A forecast day looks like { date, code, tmax, tmin, pop, mm, win: { am, pm, eve } }: WMO weather code, temperatures in C, the highest hourly
// chance of rain (%), rain in mm, and the highest chance of rain in the morning (6-12), afternoon (12-18) and evening (18-22).
import { addDaysISO, validISO } from "./when.js";

export const FORECAST_DAYS = 16; // Open-Meteo forecasts today + 15 days; beyond that we only give a seasonal note, never a made-up forecast

// English keys, translated by the UI with t().
export function wmo(code) {
  if (code === null || code === undefined || code === "" || !Number.isFinite(Number(code))) return { key: "", icon: "cloud" }; // unknown: say nothing, never "sunny"
  const c = Number(code);
  if (c === 0) return { key: "Sunny", icon: "sun" };
  if (c === 1 || c === 2) return { key: "Partly cloudy", icon: "cloud" };
  if (c === 3) return { key: "Cloudy", icon: "cloud" };
  if (c === 45 || c === 48) return { key: "Fog", icon: "cloud" };
  if (c >= 51 && c <= 57) return { key: "Drizzle", icon: "rain" };
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { key: c >= 80 ? "Showers" : "Rain", icon: "rain" };
  if (c >= 95 && c <= 99) return { key: "Thunderstorms", icon: "storm" };
  return { key: "", icon: "cloud" };
}

// dry < showers < wet < storm. Chance of rain and amount both matter: 100% for 0.2 mm is a sprinkle, 60% for 15 mm is not.
export function risk(w) {
  if (!w || !Number.isFinite(w.pop)) return null;
  const mm = Number.isFinite(w.mm) ? w.mm : 0;
  if (Number(w.code) >= 95 && w.pop >= 40) return "storm";
  if ((w.pop >= 70 && mm >= 8) || (w.pop >= 50 && mm >= 12) || mm >= 20) return "wet";
  if (w.pop >= 40 || mm >= 2) return "showers";
  return "dry";
}
export const RISK_RANK = { dry: 0, showers: 1, wet: 2, storm: 3 };
export const rain_likely = (w) => (RISK_RANK[risk(w)] ?? 0) >= 2;

// The driest part of the day, only when it is clearly better than the rest. Tropical rain is often an afternoon storm, so "am" is common.
export function bestWindow(w) {
  const win = w?.win; if (!win) return null;
  const parts = ["am", "pm", "eve"].filter((k) => Number.isFinite(win[k]));
  if (parts.length < 2) return null;
  const lo = parts.reduce((a, b) => (win[b] < win[a] ? b : a));
  const hi = Math.max(...parts.map((k) => win[k]));
  return win[lo] <= 40 && hi - win[lo] >= 25 ? lo : null;
}
export const WINDOW_TEXT = { am: "the morning", pm: "the afternoon", eve: "the evening" };

// 1 = outdoors, 0.5 = mixed, 0 = indoors. A place that is "rain_friendly" counts as covered even if it is outdoors.
export function outdoorness(p) {
  if (!p) return 0;
  const base = p.setting === "outdoor" ? 1 : p.setting === "mixed" ? 0.5 : 0;
  return p.rain_friendly && base === 1 ? 0.5 : base;
}
export const dayOutdoor = (d) => (d.stops || []).reduce((s, p) => s + outdoorness(p), 0);

// Put the most outdoor days on the driest days, but only among consecutive days in the SAME state (never across flights or other states).
// Day numbers, dates and states stay where they are; only what is planned on each day moves. Returns { days, moved: [dayNumbers] }.
export function reorderByWeather(days) {
  const out = days.map((d) => ({ ...d }));
  const moved = [];
  const wet = (k) => RISK_RANK[risk(days[k].weather)];
  const drier = (a, b) => wet(a) - wet(b) || days[a].weather.pop - days[b].weather.pop || a - b; // driest first; ties keep their order
  let i = 0;
  while (i < out.length) {
    let j = i; while (j + 1 < out.length && out[j + 1].region === out[i].region) j++;
    const idx = []; for (let k = i; k <= j; k++) if (wet(k) !== undefined) idx.push(k); // days without a forecast stay where they are
    if (idx.length >= 2 && new Set(idx.map(wet)).size > 1) {
      const slots = [...idx].sort(drier);
      // most outdoor first; equal days keep the driest-first order, so days that need no change stay where they are
      const content = [...idx].sort((a, b) => dayOutdoor(days[b]) - dayOutdoor(days[a]) || drier(a, b));
      slots.forEach((slot, n) => {
        const src = content[n];
        out[slot].stops = days[src].stops; out[slot].meals = days[src].meals;
        if (src !== slot) { out[slot].reordered = true; moved.push(out[slot].day); }
      });
    }
    i = j + 1;
  }
  moved.sort((a, b) => a - b);
  return { days: out, moved };
}

export const inForecastRange = (date, today) => validISO(date) && validISO(today) && date >= today && date <= addDaysISO(today, FORECAST_DAYS - 1);

// Seasonal notes (English keys). Typical patterns, worded as "often / can": they are not a forecast and are never shown as one.
const EAST_COAST = new Set(["KTN", "TRG", "PHG", "JHR"]);
const BORNEO = new Set(["SBH", "SWK", "LBN"]);
const ISLAND = /redang|perhentian|kapas|lang tengah|tioman|rawa|pulau besar|besar island/i;
export function seasonNotes(region, date, placeNames = []) {
  if (!validISO(date)) return [];
  const m = Number(date.slice(5, 7));
  const out = [];
  if (EAST_COAST.has(region) && (m >= 11 || m <= 3)) out.push("Northeast monsoon season (about November to March): heavy rain and rough seas are common on the east coast.");
  if (BORNEO.has(region) && (m >= 11 || m <= 2)) out.push("This is the wetter season in Borneo: expect frequent heavy showers.");
  if ((m >= 11 || m <= 2) && placeNames.some((n) => ISLAND.test(String(n || ""))) ) out.push("Many east-coast island resorts and boat services reduce or stop between about November and February. Confirm with the operator before you plan.");
  if (m >= 6 && m <= 10) out.push("Haze from regional fires can affect air quality between June and October. Check the air quality index before outdoor plans.");
  return [...new Set(out)];
}

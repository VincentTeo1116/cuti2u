// Weather on the pages: a small chip (icon, high temperature, chance of rain), notes for wet days, and the loader that gets forecasts for a trip.
// Forecasts come from our own /api/weather (cached on the server). A day with no forecast shows nothing, never a guess.
import { el, icon } from "/ui.js";
import { t, N_, getLang } from "/i18n.js";
import { wmo, risk, bestWindow, WINDOW_TEXT, inForecastRange, outdoorness, rain_likely, seasonNotes } from "/weather.js";
import { todayMYT, addDaysISO, validISO } from "/when.js";

const RISK_TEXT = { dry: N_("Mostly dry"), showers: N_("Chance of showers"), wet: N_("Rain likely"), storm: N_("Thunderstorms likely") };

// Words for screen readers and the tooltip: "Showers, high 31 degrees, 70 percent chance of rain".
export function weatherText(w) {
  const label = wmo(w.code).key ? t(wmo(w.code).key) : "";
  const parts = [label, Number.isFinite(w.tmax) ? t("high {n} degrees", { n: Math.round(w.tmax) }) : "", Number.isFinite(w.pop) ? t("{n} percent chance of rain", { n: Math.round(w.pop) }) : ""].filter(Boolean);
  return parts.join(", ");
}

export function weatherChip(w) {
  if (!w || (!Number.isFinite(w.pop) && !Number.isFinite(w.tmax))) return null;
  const r = risk(w) || "dry";
  const chip = el("span", "wx wx-" + r, null, { "data-testid": "wx-chip", "data-risk": r, role: "img", "aria-label": weatherText(w), title: weatherText(w) });
  chip.append(icon(wmo(w.code).icon, 16));
  const bits = [Number.isFinite(w.tmax) ? Math.round(w.tmax) + "°" : "", Number.isFinite(w.pop) ? t("{n}% rain", { n: Math.round(w.pop) }) : ""].filter(Boolean);
  chip.append(el("span", null, bits.join(" · ")));
  return chip;
}

// "Driest in the morning" when one part of the day is clearly better.
export function windowNote(w) {
  const k = bestWindow(w);
  return k ? t("Driest in {part}", { part: t(WINDOW_TEXT[k]) }) : "";
}
export const riskText = (w) => (RISK_TEXT[risk(w)] ? t(RISK_TEXT[risk(w)]) : "");

// Outdoor places on a day where rain is likely: names for the "consider swapping" note.
export function outdoorNames(places) { return (places || []).filter((p) => p && outdoorness(p) >= 1).map((p) => p.name); }

export const fmtTime = (iso) => { try { return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

// ---- loading forecasts for a saved or shared trip
// places: [{ day, lat, lng }], start: "YYYY-MM-DD". Returns { byDay: {1: forecast, ...}, updated, state } where state is "ok" | "unavailable" | "beyond" | "none".
// Days are grouped by spot (0.1 degree) so a trip makes only a few requests, and at most 4 of them.
export async function loadTripWeather(places, start, fetcher = fetch) {
  const out = { byDay: {}, updated: null, state: "none" };
  if (!validISO(start)) return out;
  const today = todayMYT();
  const days = [...new Set((places || []).filter((p) => Number.isInteger(p.day) && p.day >= 1 && p.day <= 14).map((p) => p.day))].sort((a, b) => a - b);
  const dated = days.map((d) => ({ day: d, date: addDaysISO(start, d - 1) }));
  const inRange = dated.filter((d) => inForecastRange(d.date, today));
  if (!dated.length) return out;
  if (!inRange.length) { out.state = "beyond"; return out; }
  const spotOf = (day) => { const p = places.find((x) => x.day === day && Number.isFinite(x.lat) && Number.isFinite(x.lng)); return p ? [p.lat, p.lng] : null; };
  const groups = new Map();
  for (const d of inRange) { const c = spotOf(d.day); if (!c) continue; const k = c.map((x) => (Math.round(x * 10) / 10).toFixed(1)).join(","); (groups.get(k) || groups.set(k, { c, items: [] }).get(k)).items.push(d); }
  const list = [...groups.values()].slice(0, 4);
  const results = await Promise.all(list.map(async (g) => {
    const dates = g.items.map((x) => x.date).sort();
    try {
      const res = await fetcher(`/api/weather?lat=${g.c[0].toFixed(3)}&lng=${g.c[1].toFixed(3)}&start=${dates[0]}&end=${dates.at(-1)}`);
      if (!res.ok) return null;
      const j = await res.json();
      return j && Array.isArray(j.days) && j.days.length ? { g, j } : null;
    } catch { return null; }
  }));
  for (const r of results) {
    if (!r) continue;
    for (const it of r.g.items) { const w = r.j.days.find((x) => x.date === it.date); if (w) out.byDay[it.day] = w; }
    out.updated = r.j.updated || out.updated;
  }
  out.state = Object.keys(out.byDay).length ? "ok" : "unavailable";
  return out;
}

// These keys are built at run time (weather.js is shared with the Worker and has no translation helper), so they are registered here for the translation files.
// A row of large day cards: the forecast at a glance. items: [{ day, date, w }]. Tapping a card scrolls to that day inside root.
export function forecastStrip(items, root) {
  const rows = (items || []).filter((x) => x && x.w && (Number.isFinite(x.w.pop) || Number.isFinite(x.w.tmax)));
  if (!rows.length) return null;
  const strip = el("div", "wxs", null, { "data-testid": "wx-strip", role: "list", "aria-label": t("Weather forecast by day") });
  const loc = { en: "en-MY", ms: "ms-MY", zh: "zh-CN" }[getLang()] || "en-MY";
  for (const { day, date, w } of rows) {
    const r = risk(w) || "dry";
    const card = el("button", "wxs-card wx-" + r, null, { type: "button", role: "listitem", "data-testid": "wx-card", "data-risk": r, "data-strip-day": String(day), "aria-label": t("Day {n}", { n: day }) + ", " + weatherText(w) });
    card.append(el("b", null, t("Day {n}", { n: day })));
    if (date) card.append(el("span", "mut", new Date(date + "T00:00:00Z").toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })));
    card.append(icon(wmo(w.code).icon, 28));
    if (Number.isFinite(w.tmax)) card.append(el("span", "wxs-temp", Math.round(w.tmax) + "°"));
    if (Number.isFinite(w.pop)) card.append(el("span", "wxs-rain", t("{n}% rain", { n: Math.round(w.pop) })));
    const k = bestWindow(w); card.append(el("span", "wxs-note", k ? t("Driest: {part}", { part: t(WINDOW_TEXT[k]) }) : riskText(w)));
    card.addEventListener("click", () => {
      const target = root?.querySelector('[data-jump-day="' + day + '"],[data-wx-day="' + day + '"]');
      if (target) target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
    strip.append(card);
  }
  return strip;
}

export const WEATHER_KEYS = [
  N_("Weather forecast by day"), N_("Driest: {part}"),
  N_("Sunny"), N_("Partly cloudy"), N_("Cloudy"), N_("Fog"), N_("Drizzle"), N_("Rain"), N_("Showers"), N_("Thunderstorms"),
  N_("the morning"), N_("the afternoon"), N_("the evening"),
  N_("Northeast monsoon season (about November to March): heavy rain and rough seas are common on the east coast."),
  N_("This is the wetter season in Borneo: expect frequent heavy showers."),
  N_("Many east-coast island resorts and boat services reduce or stop between about November and February. Confirm with the operator before you plan."),
  N_("Haze from regional fires can affect air quality between June and October. Check the air quality index before outdoor plans."),
];

// Adds the chip (and, on a rainy day, a short note naming the outdoor places) to every element in root that has data-wx-day. Safe to call again.
// byDay: { 1: [place, ...] } used only for the names in the note (optional).
export function paintWeather(root, wx, byDay = {}) {
  for (const head of root.querySelectorAll("[data-wx-day]")) {
    const day = Number(head.dataset.wxDay);
    head.querySelectorAll(".wx, .wx-note, .wx-tip").forEach((n) => n.remove());
    const w = wx?.byDay?.[day]; if (!w) continue;
    const chip = weatherChip(w); if (chip) head.append(chip);
    const wn = windowNote(w); if (wn) head.append(el("span", "mut wx-note", wn));
    if (rain_likely(w)) { const names = outdoorNames(byDay[day]); if (names.length) head.append(el("span", "wx-tip", t("Rain is likely. Outdoor places this day: {names}. You could swap one for an indoor place.", { names: names.slice(0, 4).join(", ") }), { "data-testid": "wx-tip" })); }
  }
}

// Open-Meteo's free forecast data is licensed CC BY 4.0, so a forecast is always shown with this short credit.
export function weatherCredit(tag = "div") {
  const box = el(tag, "mut small wx-credit", null, { "data-testid": "wx-source" });
  const label = t("Weather:"); box.append(label.endsWith("：") ? label : label + " ", el("a", null, "Open-Meteo.com", { href: "https://open-meteo.com/", target: "_blank", rel: "noopener" }));
  return box;
}

// The line under the start date: where the forecast comes from, or why there is none, plus typical-season notes for dates beyond the forecast.
export function fillWeatherBox(box, wx, trip, places) {
  box.replaceChildren();
  if (wx.state === "ok" && trip.start_date) { const s = forecastStrip(Object.keys(wx.byDay || {}).map(Number).sort((a, b) => a - b).map((n) => ({ day: n, date: addDaysISO(trip.start_date, n - 1), w: wx.byDay[n] })), box.parentElement); if (s) box.append(s); }
  if (wx.state === "ok" && wx.updated) box.append(weatherCredit("span"));
  if (wx.state === "unavailable") box.append(el("div", "notice", t("The weather forecast is not available right now. Please check the forecast before you go."), { "data-testid": "wx-unavailable" }));
  if (wx.state === "beyond") box.append(el("div", "notice", t("These dates are more than 16 days away, so there is no forecast yet. Check again closer to the trip."), { "data-testid": "wx-beyond" }));
  const regions = [...new Set([trip.region, ...(places || []).map((p) => p.region)].filter(Boolean))];
  const names = (places || []).map((p) => p.name);
  const notes = new Set(); for (const r of regions) for (const n of seasonNotes(r, trip.start_date, names)) notes.add(n);
  for (const n of notes) box.append(el("div", "notice", t(n), { "data-testid": "wx-season" }));
}

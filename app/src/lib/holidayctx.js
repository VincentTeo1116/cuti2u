// Public and school holidays on the days of a dated trip, from the official lists in public/holidays.js (never from the AI).
// Each day with a date and a state gets: holidays [{ en, ms, expected }] and school (true when schools in that state are on holiday).
// Returns the facts for the AI prompt: only the days that have something, or null.
import { dayInfo } from "../../public/holidays.js";
import { REGIONS } from "./nlu.js";

export function addHolidays(days) {
  if (!Array.isArray(days)) return null;
  const facts = [];
  for (const d of days) {
    if (!d || typeof d.date !== "string" || !REGIONS[d.region]) continue;
    const x = dayInfo(d.date, [d.region]);
    const seen = new Set();
    d.holidays = x.holidays.filter((h) => !seen.has(h.en) && seen.add(h.en)).map((h) => ({ en: h.en, ms: h.ms, expected: !!h.expected }));
    d.school = x.school.length > 0;
    if (d.holidays.length || d.school) {
      facts.push({ day: d.day, date: d.date, state: REGIONS[d.region], public_holidays: d.holidays.map((h) => h.en + (h.expected ? " (date expected, may change)" : "")), school_holidays: d.school });
    }
  }
  return facts.length ? facts : null;
}

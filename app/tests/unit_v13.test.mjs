// Unit tests for the weather feature: date reading, risk rules, reordering, seasonal notes, provider reply handling.
import test from "node:test";
import assert from "node:assert/strict";
import { parseWhen, addDaysISO, todayMYT, validISO } from "../public/when.js";
import { wmo, risk, bestWindow, outdoorness, dayOutdoor, reorderByWeather, seasonNotes, inForecastRange, rain_likely } from "../public/weather.js";
import { compress, fixture, clampRange, inMalaysia, dateList } from "../src/lib/weather.js";
import { factFor } from "../src/lib/weatherctx.js";

const WED = "2026-12-02"; // a Wednesday
const w = (s) => parseWhen(s, WED);

test("todayMYT is Malaysia time (UTC+8), not UTC", () => {
  assert.equal(todayMYT(Date.parse("2026-12-02T17:00:00Z")), "2026-12-03"); // 01:00 on the 3rd in Kuala Lumpur
  assert.equal(todayMYT(Date.parse("2026-12-02T15:59:00Z")), "2026-12-02");
});
test("parseWhen: English", () => {
  assert.deepEqual(w("going to Penang tomorrow"), { start: "2026-12-03", end: null });
  assert.deepEqual(w("this weekend in Melaka"), { start: "2026-12-05", end: "2026-12-06" });
  assert.deepEqual(w("next weekend"), { start: "2026-12-12", end: "2026-12-13" });
  assert.deepEqual(w("next Friday"), { start: "2026-12-11", end: null }, "next Friday = Friday of next week");
  assert.deepEqual(w("Friday"), { start: "2026-12-04", end: null }, "a bare weekday = the coming one");
  assert.deepEqual(w("next week"), { start: "2026-12-07", end: "2026-12-13" });
  assert.deepEqual(w("in 3 days"), { start: "2026-12-05", end: null });
  assert.deepEqual(w("day after tomorrow"), { start: "2026-12-04", end: null });
  assert.deepEqual(w("on 25/12"), { start: "2026-12-25", end: null });
  assert.deepEqual(w("5 Dec"), { start: "2026-12-05", end: null });
  assert.deepEqual(w("December 20th"), { start: "2026-12-20", end: null });
  assert.deepEqual(w("2026-12-24 trip"), { start: "2026-12-24", end: null });
});
test("parseWhen: Bahasa Melayu and Chinese", () => {
  assert.equal(w("esok nak makan").start, "2026-12-03"); assert.equal(w("lusa").start, "2026-12-04"); assert.equal(w("Jumaat depan").start, "2026-12-11");
  assert.deepEqual(w("hujung minggu ini"), { start: "2026-12-05", end: "2026-12-06" });
  assert.equal(w("minggu depan").start, "2026-12-07");
  assert.equal(w("明天去槟城").start, "2026-12-03"); assert.equal(w("后天").start, "2026-12-04"); assert.equal(w("下周五").start, "2026-12-11");
  assert.deepEqual(w("这个周末"), { start: "2026-12-05", end: "2026-12-06" });
  assert.equal(w("12月20日").start, "2026-12-20");
});
test("parseWhen: weekends on a weekend day, and a date already passed rolls to next year", () => {
  assert.deepEqual(parseWhen("this weekend", "2026-12-05"), { start: "2026-12-05", end: "2026-12-06" }, "on Saturday, this weekend is today");
  assert.deepEqual(parseWhen("this weekend", "2026-12-06"), { start: "2026-12-06", end: null }, "on Sunday only today is left");
  assert.equal(parseWhen("5 Jan", "2026-12-20").start, "2027-01-05");
  assert.equal(parseWhen("31/12", "2026-12-20").start, "2026-12-31");
});
test("parseWhen: refuses to guess", () => {
  for (const s of ["", "what is good to eat", "3 days in Penang", "2.5 hours drive", "1/2 day tour", "a 1.5km walk", "30/02", "32 Dec", "0/5", "in 99 days", "in 0 days", "hello"]) assert.equal(w(s), null, JSON.stringify(s));
  assert.equal(parseWhen(null, WED), null); assert.equal(parseWhen(42, WED), null); assert.equal(parseWhen("tomorrow", "garbage"), null);
  assert.equal(parseWhen("2026-02-30", WED), null, "an impossible ISO date is not a date");
  assert.equal(parseWhen("2020-01-01", WED), null, "a past date is not offered");
  assert.equal(parseWhen("x".repeat(100000) + " tomorrow", WED), null, "only the first 600 characters are read");
});
test("parseWhen: month arithmetic is right", () => {
  assert.equal(addDaysISO("2026-12-31", 1), "2027-01-01"); assert.equal(addDaysISO("2027-02-28", 1), "2027-03-01"); assert.equal(addDaysISO("2028-02-28", 1), "2028-02-29");
  assert.ok(validISO("2028-02-29") && !validISO("2027-02-29") && !validISO("2026-13-01") && !validISO("26-1-1"));
  assert.equal(parseWhen("tomorrow", "2026-12-31").start, "2027-01-01");
});

test("wmo and risk: one rule for wet days, with amount as well as chance", () => {
  assert.equal(wmo(0).icon, "sun"); assert.equal(wmo(63).icon, "rain"); assert.equal(wmo(95).icon, "storm"); assert.equal(wmo(81).key, "Showers"); assert.equal(wmo(999).key, "", "unknown code: no claim"); assert.equal(wmo(null).key, "", "a missing code is never shown as sunny"); assert.equal(wmo(undefined).key, ""); assert.equal(wmo("").key, ""); assert.equal(wmo(3).key, "Cloudy");
  assert.equal(risk({ pop: 10, mm: 0, code: 1 }), "dry");
  assert.equal(risk({ pop: 45, mm: 1, code: 3 }), "showers");
  assert.equal(risk({ pop: 100, mm: 0.2, code: 61 }), "showers", "100% for a sprinkle is not a wet day");
  assert.equal(risk({ pop: 90, mm: 10, code: 81 }), "wet");
  assert.equal(risk({ pop: 55, mm: 15, code: 80 }), "wet", "a lot of rain counts even at 55%");
  assert.equal(risk({ pop: 100, mm: 5, code: 95 }), "storm");
  assert.equal(risk({ pop: 10, mm: 0, code: 95 }), "dry", "a thunder code with a low chance is not a storm day");
  assert.equal(risk(null), null); assert.equal(risk({ pop: null }), null); assert.equal(risk({}), null);
  assert.ok(rain_likely({ pop: 90, mm: 10, code: 81 }) && !rain_likely({ pop: 20, mm: 0, code: 1 }) && !rain_likely(null));
});
test("bestWindow: only when one part of the day is clearly better", () => {
  assert.equal(bestWindow({ win: { am: 7, pm: 100, eve: 100 } }), "am");
  assert.equal(bestWindow({ win: { am: 80, pm: 20, eve: 70 } }), "pm");
  assert.equal(bestWindow({ win: { am: 70, pm: 80, eve: 90 } }), null, "wet all day: no good window");
  assert.equal(bestWindow({ win: { am: 20, pm: 25, eve: 30 } }), null, "dry all day: nothing to choose");
  assert.equal(bestWindow({ win: { am: 10 } }), null); assert.equal(bestWindow({}), null); assert.equal(bestWindow(null), null);
});
test("outdoorness: indoor 0, mixed half, outdoor 1, a covered outdoor place counts half", () => {
  assert.equal(outdoorness({ setting: "indoor" }), 0); assert.equal(outdoorness({ setting: "mixed" }), 0.5); assert.equal(outdoorness({ setting: "outdoor" }), 1);
  assert.equal(outdoorness({ setting: "outdoor", rain_friendly: true }), 0.5); assert.equal(outdoorness(null), 0); assert.equal(outdoorness({}), 0);
  assert.equal(dayOutdoor({ stops: [{ setting: "outdoor" }, { setting: "indoor" }, { setting: "mixed" }] }), 1.5); assert.equal(dayOutdoor({}), 0);
});

const D = (day, region, setting, pop, mm, code) => ({ day, region, date: "2026-12-0" + day, stops: [{ name: "s" + day, setting }], meals: [{ name: "m" + day }], weather: pop === undefined ? null : { pop, mm, code } });
const names = (r) => r.days.map((d) => d.stops[0].name + "/" + d.meals[0].name).join(" ");
test("reorderByWeather: outdoor day goes to the dry day, meals move with their stops", () => {
  const r = reorderByWeather([D(1, "PNG", "outdoor", 100, 15, 95), D(2, "PNG", "indoor", 5, 0, 1)]);
  assert.equal(names(r), "s2/m2 s1/m1"); assert.deepEqual(r.moved, [1, 2]);
  assert.deepEqual(r.days.map((d) => d.day), [1, 2]); assert.deepEqual(r.days.map((d) => d.date), ["2026-12-01", "2026-12-02"], "day numbers and dates stay");
  assert.equal(r.days[0].weather.pop, 100, "the forecast stays with its date");
});
test("reorderByWeather: already right, equal weather, equal places and other states are left alone", () => {
  assert.deepEqual(reorderByWeather([D(1, "PNG", "outdoor", 5, 0, 1), D(2, "PNG", "indoor", 100, 15, 95)]).moved, []);
  assert.deepEqual(reorderByWeather([D(1, "PNG", "outdoor", 100, 15, 95), D(2, "PNG", "indoor", 100, 15, 95)]).moved, [], "same weather: no reason to move");
  assert.deepEqual(reorderByWeather([D(1, "PNG", "outdoor", 100, 15, 95), D(2, "PNG", "outdoor", 5, 0, 1)]).moved, [], "equally outdoor: no reason to move");
  assert.deepEqual(reorderByWeather([D(1, "PNG", "outdoor", 100, 15, 95), D(2, "KUL", "indoor", 5, 0, 1)]).moved, [], "different states are never swapped");
  assert.deepEqual(reorderByWeather([D(1, "PNG", "outdoor", 100, 15, 95), D(2, "PNG", "indoor")]).moved, [], "a day without a forecast is left out; one forecast day alone has nothing to swap with");
  assert.deepEqual(reorderByWeather([]).days, []); assert.deepEqual(reorderByWeather([D(1, "PNG", "outdoor", 100, 15, 95)]).moved, []);
});
test("reorderByWeather: a permutation (property): same stops, never lost or duplicated, wetter days never hold more outdoor places", () => {
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const SET = ["indoor", "outdoor", "mixed"]; const regs = ["PNG", "PNG", "PNG", "KDH"];
  for (let t = 0; t < 400; t++) {
    const n = 1 + Math.floor(rnd() * 7);
    const days = Array.from({ length: n }, (_, i) => ({ day: i + 1, region: regs[Math.floor(rnd() * regs.length)], date: "d" + i, stops: Array.from({ length: Math.floor(rnd() * 4) }, (_, k) => ({ name: `s${i}.${k}`, setting: SET[Math.floor(rnd() * 3)], rain_friendly: rnd() < 0.3 })), meals: [{ name: "m" + i }], weather: rnd() < 0.15 ? null : { pop: Math.floor(rnd() * 101), mm: Math.floor(rnd() * 25), code: [1, 3, 61, 80, 95][Math.floor(rnd() * 5)] } }));
    const r = reorderByWeather(days);
    assert.equal(r.days.length, n);
    const all = (x) => x.flatMap((d) => [...d.stops.map((s) => s.name), ...d.meals.map((m) => m.name)]).sort().join();
    assert.equal(all(r.days), all(days), "same places");
    r.days.forEach((d, i) => { assert.equal(d.day, days[i].day); assert.equal(d.region, days[i].region); assert.equal(d.date, days[i].date); assert.equal(d.weather, days[i].weather); });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = r.days[i], b = r.days[j];
      if (a.region !== b.region || !a.weather || !b.weather) continue;
      // days with a forecast inside one run of consecutive same-state days (days without a forecast are skipped)
      const lo = Math.min(i, j), hi = Math.max(i, j); let group = true;
      for (let k = lo; k <= hi; k++) if (r.days[k].region !== a.region) group = false;
      if (group && risk(a.weather) !== null && risk(b.weather) !== null && ["dry", "showers", "wet", "storm"].indexOf(risk(a.weather)) < ["dry", "showers", "wet", "storm"].indexOf(risk(b.weather))) assert.ok(dayOutdoor(a) >= dayOutdoor(b), `drier day ${a.day} should be at least as outdoor as wetter day ${b.day}`);
    }
  }
});

test("seasonNotes: typical patterns only, in the months they apply", () => {
  assert.ok(seasonNotes("TRG", "2026-12-10").some((s) => /monsoon/i.test(s)));
  assert.ok(seasonNotes("KTN", "2027-02-01").some((s) => /monsoon/i.test(s)));
  assert.ok(!seasonNotes("TRG", "2026-06-10").some((s) => /monsoon/i.test(s)), "not in June");
  assert.ok(!seasonNotes("MLK", "2026-12-10").some((s) => /monsoon/i.test(s)), "west coast has no east-coast monsoon note");
  assert.ok(seasonNotes("TRG", "2026-12-10", ["Pulau Redang"]).some((s) => /island/i.test(s)));
  assert.ok(!seasonNotes("TRG", "2026-06-10", ["Pulau Redang"]).some((s) => /island/i.test(s)), "boats run in June");
  assert.ok(seasonNotes("SBH", "2026-12-10").some((s) => /Borneo/i.test(s)));
  assert.ok(seasonNotes("PNG", "2026-08-10").some((s) => /haze/i.test(s)));
  assert.deepEqual(seasonNotes("PNG", "garbage"), []); assert.deepEqual(seasonNotes("PNG", "2026-04-10"), []);
  for (const s of seasonNotes("TRG", "2026-12-10", ["Perhentian"])) assert.ok(!/will|forecast/i.test(s), "worded as typical, never as a forecast: " + s);
});
test("inForecastRange: today .. today+15", () => {
  assert.ok(inForecastRange("2026-12-02", WED) && inForecastRange("2026-12-17", WED));
  assert.ok(!inForecastRange("2026-12-18", WED) && !inForecastRange("2026-12-01", WED) && !inForecastRange("nope", WED));
});

test("compress: a provider reply becomes our shape; missing numbers stay null, never zero", () => {
  const json = { daily: { time: ["2026-12-03", "2026-12-04"], weather_code: [95, null], temperature_2m_max: [31.4, 32], temperature_2m_min: [24.2, null], precipitation_probability_max: [90, null], precipitation_sum: [14.26, 0] },
    hourly: { time: ["2026-12-03T05:00", "2026-12-03T07:00", "2026-12-03T09:00", "2026-12-03T14:00", "2026-12-03T19:00", "2026-12-03T23:00", "2026-12-04T10:00"], precipitation_probability: [99, 10, 20, 90, 60, 80, 5] } };
  const d = compress(json, null);
  assert.deepEqual(d[0], { date: "2026-12-03", code: 95, tmax: 31.4, tmin: 24.2, pop: 90, mm: 14.3, win: { am: 20, pm: 90, eve: 60 } }, "5 am and 11 pm are not in any window");
  assert.equal(d[1].code, null); assert.equal(d[1].tmin, null); assert.equal(d[1].pop, null); assert.equal(d[1].mm, 0);
  assert.equal(compress(json, ["2026-12-04"]).length, 1, "only the requested dates");
  assert.equal(compress(null, null), null); assert.equal(compress({}, null), null); assert.equal(compress({ daily: {} }, null), null);
  assert.equal(compress({ daily: { time: ["2026-12-03"] } }, null)[0].pop, null, "no arrays at all: all null, not a crash");
  assert.equal(risk(compress({ daily: { time: ["2026-12-03"] } }, null)[0]), null, "and no risk is claimed from missing data");
});
test("fixture and ranges", () => {
  const f = fixture(["2026-12-03", "2026-12-04"]); assert.equal(f[0].code, 95); assert.equal(f[1].code, 1);
  assert.deepEqual(clampRange("2026-12-01", "2026-12-04", WED), { start: "2026-12-02", end: "2026-12-04" }, "the past part is cut off");
  assert.deepEqual(clampRange("2026-12-10", "2026-12-30", WED), { start: "2026-12-10", end: "2026-12-17" }, "the far part is cut off");
  assert.equal(clampRange("2026-12-20", "2026-12-25", WED), null); assert.equal(clampRange("2026-11-20", "2026-11-25", WED), null); assert.equal(clampRange("2026-12-05", "2026-12-03", WED), null); assert.equal(clampRange("x", "y", WED), null);
  assert.equal(dateList("2026-12-02", "2026-12-04").length, 3); assert.equal(dateList("2026-12-02", "2027-03-01").length, 16, "never more than 16 days");
  assert.ok(inMalaysia(3.1, 101.7) && inMalaysia(1.4, 103.7) && inMalaysia(5.9, 116) && !inMalaysia(51, 0) && !inMalaysia(NaN, 100) && !inMalaysia(3, undefined) && !inMalaysia(13.7, 100.5), "Bangkok is not Malaysia");
});
test("factFor: plain words for the model, nothing for a missing forecast", () => {
  const f = factFor({ code: 95, tmax: 31, tmin: 24, pop: 90, mm: 14, win: { am: 10, pm: 90, eve: 60 } });
  assert.equal(f.summary, "Thunderstorms"); assert.equal(f.risk, "storm"); assert.equal(f.driest_part_of_day, "the morning"); assert.equal(f.rain_chance_percent, 90);
  assert.equal(factFor(null), null);
});

test("trip length: 3D2N, nights, and explicit days are read exactly; explicit days beat the model", async () => {
  const { heuristic } = await import("../src/lib/nlu.js");
  const days = (m) => heuristic(m, {}).days;
  assert.equal(days("3D2N Johor esok include Desaru"), 3);
  assert.equal(days("3d2n Penang next friday"), 3);
  assert.equal(days("2D1N KL esok"), 2);
  assert.equal(days("3 hari 2 malam Johor"), 3);
  assert.equal(days("3 days 2 nights Melaka"), 3);
  assert.equal(days("2 nights in Langkawi"), 3);
  assert.equal(days("Johor 3天2晚"), 3);
  assert.equal(days("trip to Ipoh"), null);
  assert.equal(days("dinner at 7 near KLCC"), null); // "7" alone is not a trip length
  assert.equal(heuristic("3D2N Johor", {}).days_said, true);
  assert.equal(heuristic("trip to Ipoh", {}).days_said, false);
});

test("streamText reports finish_reason, so a cut-off answer can be flagged", async () => {
  const { streamText } = await import("../src/lib/ilmu.js");
  const body = (chunks) => new Response(chunks.map((c) => "data: " + JSON.stringify(c) + "\n\n").join("") + "data: [DONE]\n\n");
  const cut = {}, ok = {};
  let text = ""; for await (const p of streamText(body([{ choices: [{ delta: { content: "Day 1" } }] }, { choices: [{ delta: {}, finish_reason: "length" }] }]), 5000, cut)) text += p;
  assert.equal(text, "Day 1"); assert.equal(cut.finish, "length");
  for await (const p of streamText(body([{ choices: [{ delta: { content: "ok" } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]), 5000, ok)) void p;
  assert.equal(ok.finish, "stop");
});
test("prompt: with no forecast the model is told not to write any weather", async () => {
  const { buildSystemPrompt } = await import("../src/lib/answer.js");
  const q = { language: "en", intent: "trip", days: 2 };
  assert.match(buildSystemPrompt(q, [], null, null, null), /NO FORECAST/);
  assert.doesNotMatch(buildSystemPrompt(q, [], null, null, { rows: [] }), /NO FORECAST/);
});

test("free text naming several states becomes a multi-state plan with visible assumed airports", async () => {
  const { inferPlan } = await import("../src/lib/multistate.js");
  const { findRegions } = await import("../src/lib/nlu.js");
  assert.deepEqual(findRegions("how if i want go sabah and kuching for a 5D4N trip?"), ["SBH", "SWK"]);
  assert.deepEqual(findRegions("Kuching then Sabah"), ["SWK", "SBH"]); // order of mention, not of the table
  const p = inferPlan("how if i want go sabah and kuching for a 5D4N trip?", 5);
  assert.deepEqual(p.states, ["SBH", "SWK"]); assert.equal(p.from, "bki"); assert.equal(p.to, "kch"); assert.equal(p.days, 5);
  assert.equal(inferPlan("trip to sabah 5 days", 5), null);          // one state: unchanged behaviour
  assert.equal(inferPlan("sabah and kuching", null), null);          // no length given
  assert.equal(inferPlan("sabah and kuching 1 day", 1), null);       // too short for two states
  assert.equal(inferPlan("sabah kuching penang langkawi johor melaka kl 7 days", 7), null); // more states than the form allows
});

test("day grouping on the real dataset: no day mixes far-apart towns, nothing duplicated, never more days than asked", async () => {
  const { groupDays } = await import("../src/lib/daygroup.js");
  const { hav } = await import("../src/lib/retrieve.js");
  const { readFileSync } = await import("node:fs");
  const all = JSON.parse(readFileSync(new URL("../../dataset/out/attractions.json", import.meta.url), "utf8"));
  const rows = Array.isArray(all) ? all : all.items;
  const byRegion = {}; for (const r of rows) (byRegion[r.region] ||= []).push(r);
  let checked = 0;
  for (const [region, list] of Object.entries(byRegion)) {
    for (let seed = 0; seed < 3; seed++) for (const days of [1, 2, 3, 4, 5]) {
      const ranked = list.map((r, i) => ({ r, k: ((i + 1) * 7919 * (seed + 1)) % 997 })).sort((a, b) => a.k - b.k).map((x) => x.r); // a different "relevance" order each seed
      const perDay = 3, chosen = ranked.slice(0, Math.min(days * perDay, 20));
      const out = groupDays(chosen, ranked, days, perDay, hav);
      assert.ok(out.length <= days, region + " returned more days than asked");
      const ids = out.flat().map((s) => s.id); assert.equal(new Set(ids).size, ids.length, region + " duplicated a stop");
      for (const d of out) { assert.ok(d.length >= 1 && d.length <= perDay + 1, region + " day size " + d.length); for (const a of d) for (const b of d) assert.ok(hav(a.lat, a.lng, b.lat, b.lng) <= 70.0001, `${region}: ${a.id} and ${b.id} are ${Math.round(hav(a.lat, a.lng, b.lat, b.lng))} km apart on one day`); }
      if (list.length >= days * perDay + 3 && region !== "SBH" && region !== "SWK") assert.equal(out.length, days, region + " " + days + " days: got " + out.length);
      checked++;
    }
  }
  assert.ok(checked >= 40);
});

// Unit tests for the 2027 holiday table (transcribed from the official BKPP list) and the long-weekend finder.
import test from "node:test";
import assert from "node:assert/strict";
import { holidaysFor, replacementDays, longWeekends, weekendOf, STATES, dow, HOLIDAY_SOURCE } from "../public/holidays.js";

test("source is the official 2027 table", () => {
  assert.equal(HOLIDAY_SOURCE.year, 2027);
  assert.match(HOLIDAY_SOURCE.url, /^https:\/\/www\.kabinet\.gov\.my\/.+HKA_2027\.pdf$/);
});

test("federal holidays apply in every state (Deepavali everywhere except Sarawak)", () => {
  const fed = ["2027-02-06", "2027-03-10", "2027-03-11", "2027-05-01", "2027-05-17", "2027-05-20", "2027-06-06", "2027-06-07", "2027-08-15", "2027-08-31", "2027-09-16", "2027-12-25"];
  for (const s of STATES) {
    const ds = new Set(holidaysFor(s).map((h) => h.date));
    for (const d of fed) assert.ok(ds.has(d), `${s} ${d}`);
    assert.equal(ds.has("2027-10-28"), s !== "SWK", `Deepavali ${s}`);
  }
});

test("state holidays from the table: spot checks", () => {
  const has = (s, d) => holidaysFor(s).some((h) => h.date === d);
  assert.ok(has("KUL", "2027-02-01") && has("LBN", "2027-02-01") && !has("SGR", "2027-02-01"), "Federal Territory Day");
  assert.ok(!has("JHR", "2027-01-01") && !has("KDH", "2027-01-01") && !has("KTN", "2027-01-01") && !has("PLS", "2027-01-01") && !has("TRG", "2027-01-01") && has("KUL", "2027-01-01"), "New Year");
  assert.ok(has("SWK", "2027-06-01") && has("SWK", "2027-06-02") && !has("SBH", "2027-06-01"), "Gawai");
  assert.ok(has("SBH", "2027-05-30") && has("LBN", "2027-05-31"), "Kaamatan");
  assert.ok(has("MLK", "2027-03-12") && !has("KUL", "2027-03-12"), "Raya third day in Melaka only");
  assert.ok(has("KTN", "2027-05-18") && has("PLS", "2027-05-18") && !has("SGR", "2027-05-18"), "Raya Haji second day");
  assert.deepEqual(holidaysFor("TRG").filter((h) => /Isra/.test(h.en)).map((h) => h.date), ["2027-01-06", "2027-12-26"], "Isra' and Mi'raj twice in 2027");
  // weekdays in the table match the dates
  assert.equal(dow("2027-02-06"), 6); assert.equal(dow("2027-10-28"), 4); assert.equal(dow("2027-12-25"), 6);
});

test("Islamic and 'subject to change' dates are expected; fixed dates are not", () => {
  const kl = holidaysFor("KUL");
  assert.ok(kl.find((h) => h.date === "2027-03-10").expected);
  assert.ok(kl.find((h) => h.date === "2027-10-28").expected, "Deepavali is marked subject to change in the table");
  assert.equal(kl.find((h) => h.date === "2027-08-31").expected, false);
});

test("weekends: Friday-Saturday in Kedah, Kelantan, Terengganu; Saturday-Sunday elsewhere, Johor included", () => {
  assert.deepEqual(weekendOf("KDH"), [5, 6]); assert.deepEqual(weekendOf("TRG"), [5, 6]);
  assert.deepEqual(weekendOf("JHR"), [6, 0]); assert.deepEqual(weekendOf("KUL"), [6, 0]);
});

test("replacement days: Sunday holiday -> Monday, skipping a day that is already a holiday; all expected", () => {
  const kl = replacementDays("KUL");
  assert.deepEqual(kl.map((r) => [r.for, r.date]), [["2027-02-07", "2027-02-08"], ["2027-06-06", "2027-06-08"], ["2027-08-15", "2027-08-16"]]);
  assert.ok(kl.every((r) => r.expected && r.replacement));
  assert.equal(replacementDays("JHR").find((r) => r.for === "2027-02-07").date, "2027-02-09", "8 Feb is already Awal Ramadan in Johor");
  // a Friday-Saturday state replaces Friday holidays, not Sunday ones
  assert.ok(!replacementDays("TRG").some((r) => r.for === "2027-02-07"));
});

test("long weekends: real breaks with their holidays; bridges say which days of leave", () => {
  const kl = longWeekends("KUL");
  const cny = kl.find((w) => w.start === "2027-02-06" && !w.leave.length);
  assert.deepEqual([cny.end, cny.days], ["2027-02-08", 3]);
  assert.ok(cny.holidays.some((h) => h.replacement));
  const raya = kl.find((w) => w.start === "2027-03-10" && w.leave.length === 1);
  assert.deepEqual([raya.end, raya.days, raya.leave], ["2027-03-14", 5, ["2027-03-12"]]);
  assert.ok(raya.expected);
  for (const w of kl) { assert.ok(w.days >= 3 && w.holidays.length > 0); assert.ok(w.leave.length <= 2); assert.ok(w.start <= w.end); }
  // Terengganu's Raya Haji: Friday-Saturday weekend plus Arafah, Raya Haji and its second day
  const trg = longWeekends("TRG").find((w) => w.start === "2027-05-14" && !w.leave.length);
  assert.deepEqual([trg.end, trg.days], ["2027-05-18", 5]);
});

test("long weekends: window and bad input", () => {
  assert.deepEqual(longWeekends("XXX"), []);
  assert.deepEqual(longWeekends("KUL", "2028-01-01", "2028-12-31"), [], "no data outside 2027: nothing invented");
  const may = longWeekends("SGR", "2027-05-01", "2027-05-31");
  assert.ok(may.length && may.every((w) => w.end >= "2027-05-01" && w.start <= "2027-05-31"));
});

test("home state: client and server keep only a known state code", async () => {
  const { sanitizeProfile } = await import("../src/auth.js");
  const { normProfile, profileIsBlank, blankProfile, chatProfile } = await import("../public/profile.js");
  for (const [v, want] of [["SGR", "SGR"], ["sgr", null], ["XXX", null], [5, null], [null, null], ["__proto__", null]]) {
    assert.equal(sanitizeProfile({ home: v }).home, want, String(v));
    assert.equal(normProfile({ home: v }, []).home, want, String(v));
  }
  assert.equal(profileIsBlank(normProfile({ home: "KUL" }, [])), false, "a profile with only a home state is not blank (it is synced)");
  assert.ok(profileIsBlank(blankProfile()));
  assert.ok(!("home" in chatProfile(normProfile({ home: "KUL" }, []))), "the home state is never sent with a chat question");
});

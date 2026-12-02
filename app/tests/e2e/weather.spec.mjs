// Weather on the pages: chips in chat answers, in My trips (editor, timeline), on the shared trip page; honest empty and failure states; privacy of the request.
// The forecast service is replaced by fixed forecasts (page.route), so these tests assert behaviour, never the real weather.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, sse, freshIp } from "./helpers.mjs";

test.use({ acceptDownloads: true });
const uniq = () => "wx" + Date.now().toString(36) + Math.floor(Math.random() * 10000);
const H = () => ({ "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" });
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const addDays = (s, k) => new Date(Date.parse(s + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);

const WET = (date) => ({ date, code: 95, tmax: 31, tmin: 24, pop: 90, mm: 14, win: { am: 20, pm: 90, eve: 60 } });
const DRY = (date) => ({ date, code: 1, tmax: 33, tmin: 25, pop: 10, mm: 0, win: { am: 5, pm: 10, eve: 5 } });
const forecastFor = (date, k) => (Number(date.slice(8, 10)) % 2 === 1 ? WET(date) : DRY(date));
let apiCalls;
async function mockWeather(page, { mode = "ok", fn = forecastFor } = {}) {
  apiCalls = [];
  await page.route("**/api/weather*", (route) => {
    const u = new URL(route.request().url()); apiCalls.push({ q: u.search, headers: route.request().headers() });
    if (mode === "down") return route.fulfill({ json: { days: [], unavailable: true } });
    if (mode === "beyond") return route.fulfill({ json: { days: [], beyond: true } });
    const s = u.searchParams.get("start"), e = u.searchParams.get("end") || s; const days = [];
    for (let d = s; d <= e; d = addDays(d, 1)) days.push(fn(d));
    return route.fulfill({ json: { days, updated: new Date().toISOString(), source: "Open-Meteo" } });
  });
}
async function login(page) {
  const h = H();
  expect((await page.request.post("/api/auth/test-login", { headers: h, data: { sub: uniq(), name: "Weather Tester" } })).status()).toBe(200);
  return h;
}
const A = (id, name, setting = "outdoor") => ({ type: "attraction", id, name, region: "MLK", city: "Melaka", lat: 2.19, lng: 102.25, categories: ["heritage"], setting, rain_friendly: false, fee_myr: [0, 0], confidence: "high" });
const d1 = addDays(today, 2), d2 = addDays(today, 3);
const w1 = Number(d1.slice(8, 10)) % 2 === 1 ? WET(d1) : DRY(d1), w2 = Number(d2.slice(8, 10)) % 2 === 1 ? WET(d2) : DRY(d2);
const CARDS = { days: [
  { day: 1, date: d1, region: "MLK", stops: [A("att-mlk-001", "A Famosa")], meals: [], weather: w1, reordered: true },
  { day: 2, date: d2, region: "MLK", stops: [A("att-mlk-002", "Stadthuys", "indoor")], meals: [], weather: w2 },
], weather: { state: "ok", updated: new Date().toISOString(), season: [], moved: [1, 2] } };
const mockPlan = (page, cards) => page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards, degraded: [] }], ["delta", { text: "Here is your plan." }], ["done", {}]]) }));
const ask = async (page) => { await page.goto("/"); await page.getByTestId("composer").fill("plan melaka"); await page.getByTestId("send").click(); await expect(page.getByTestId("bot-text").last()).toContainText("plan"); };

test("chat answer: each day shows its forecast, the driest part of the day, a 'moved' badge and a source line", async ({ page }) => {
  await prepare(page); await mockPlan(page, CARDS); await ask(page);
  const chips = page.getByTestId("wx-chip");
  await expect(chips).toHaveCount(2);
  const risks = await chips.evaluateAll((c) => c.map((x) => x.dataset.risk));
  expect(risks).toEqual([w1.pop > 50 ? "storm" : "dry", w2.pop > 50 ? "storm" : "dry"]);
  await expect(chips.first()).toHaveAttribute("aria-label", /percent chance of rain/);
  await expect(chips.first()).toHaveAttribute("aria-label", /high 3\d degrees/);
  await expect(chips.first()).toContainText("°"); await expect(chips.first()).toContainText("%");
  await expect(page.getByTestId("wx-moved")).toHaveCount(1);
  await expect(page.getByTestId("wx-rearranged")).toContainText("Day 1, Day 2");
  await expect(page.getByTestId("wx-source")).toContainText("Open-Meteo");
  await expect(page.getByTestId("wx-source")).toContainText("check again the day before");
  if (w1.pop > 50) await expect(page.getByTestId("day-label").first()).toContainText("Driest in the morning");
  await expect(page.getByTestId("wx-unavailable")).toHaveCount(0);
});
test("chat answer: no dates means no weather UI at all", async ({ page }) => {
  await prepare(page); await mockPlan(page, { days: [{ day: 1, region: "MLK", stops: [A("att-mlk-001", "A Famosa")], meals: [] }] }); await ask(page);
  await expect(page.getByTestId("wx-chip")).toHaveCount(0); await expect(page.getByTestId("wx-source")).toHaveCount(0); await expect(page.getByTestId("wx-moved")).toHaveCount(0);
});
test("chat answer: forecast unavailable and dates too far ahead are said plainly, with seasonal notes worded as typical", async ({ page }) => {
  await prepare(page);
  await mockPlan(page, { days: [{ day: 1, date: d1, region: "MLK", stops: [A("att-mlk-001", "A Famosa")], meals: [] }], weather: { state: "unavailable", season: [], moved: [] } }); await ask(page);
  await expect(page.getByTestId("wx-unavailable")).toContainText("not available right now"); await expect(page.getByTestId("wx-chip")).toHaveCount(0);
  const p2 = await page.context().newPage(); await prepare(p2);
  await mockPlan(p2, { days: [{ day: 1, date: addDays(today, 40), region: "TRG", stops: [A("att-trg-001", "Somewhere")], meals: [] }], weather: { state: "beyond", season: ["Northeast monsoon season (about November to March): heavy rain and rough seas are common on the east coast."], moved: [] } }); await ask(p2);
  await expect(p2.getByTestId("wx-beyond")).toContainText("more than 16 days away"); await expect(p2.getByTestId("wx-season")).toContainText("are common"); // worded as typical
  await expect(p2.getByTestId("wx-season")).not.toContainText(/forecast|will /i);
  await expect(p2.getByTestId("wx-chip")).toHaveCount(0);
});
test("chat answer: a food question about one date shows that day's forecast", async ({ page }) => {
  await prepare(page);
  await mockPlan(page, { items: [{ type: "restaurant", id: "res-mlk-001", name: "Cafe One", region: "MLK", city: "Melaka", lat: 2.2, lng: 102.26, cuisine: ["malay"], halal_status: "unknown", price_myr: [8, 15], menu: [], allergens_present: [], transit: null, confidence: "high" }], weather: { state: "ok", updated: new Date().toISOString(), season: [], moved: [], single: DRY(d1) } });
  await ask(page);
  await expect(page.getByTestId("wx-single")).toBeVisible(); await expect(page.getByTestId("wx-single").getByTestId("wx-chip")).toHaveAttribute("data-risk", "dry");
});

const seed = async (page, { start, places }) => {
  await prepare(page); const h = await login(page);
  const r = await (await page.request.post("/api/trips", { headers: h, data: { name: "Rainy plans", start_date: start, places } })).json();
  return { id: r.trip.id, h };
};
const openTrip = async (page) => { await page.goto("/"); if (await page.locator("#menuBtn").isVisible()) await page.locator("#menuBtn").click(); await page.getByTestId("trips-open").click(); await page.getByTestId("trip-row").first().click(); await expect(page.getByTestId("plan-list")).toBeVisible(); };
const P = [{ type: "attraction", place_id: "att-mlk-001", day: 1 }, { type: "attraction", place_id: "att-mlk-002", day: 1 }, { type: "attraction", place_id: "att-mlk-003", day: 2 }, { type: "restaurant", place_id: "res-mlk-001", day: 2 }];

test("trips: day headers get forecast chips after load, a rain note names outdoor places, and it stays after a move", async ({ page }) => {
  const s = await seed(page, { start: addDays(today, 3), places: P });
  await mockWeather(page, { fn: (d) => WET(d) }); // every day stormy (registered after prepare(): the later route wins)
  await openTrip(page);
  await expect(page.getByTestId("day-head").first().getByTestId("wx-chip")).toBeVisible();
  await expect(page.getByTestId("day-head").first().getByTestId("wx-chip")).toHaveAttribute("data-risk", "storm");
  const g = await (await page.request.get(`/api/trips/${s.id}`, { headers: { "x-test-ip": freshIp() } })).json();
  const outdoorDay1 = g.places.filter((p) => p.day === 1 && p.place.setting === "outdoor").map((p) => p.place.name);
  if (outdoorDay1.length) { await expect(page.getByTestId("wx-tip").first()).toContainText(outdoorDay1[0].slice(0, 12)); await expect(page.getByTestId("wx-tip").first()).toContainText("swap"); }
  await expect(page.getByTestId("wx-source")).toContainText("Open-Meteo");
  await expect(page.getByTestId("day-head").nth(2)).not.toContainText("%"); // the spare empty day has no places, so no forecast
  // reorder: the chips come back after the trip reloads
  await page.getByTestId("place-row").nth(0).getByTestId("move-down").click();
  await expect.poll(async () => (await page.getByTestId("wx-chip").count())).toBeGreaterThanOrEqual(2);
  // timeline tab shows them on its day headings
  await page.getByTestId("tab-timeline").click();
  await expect(page.getByTestId("trip-panel").getByTestId("wx-chip").first()).toBeVisible();
  await page.getByTestId("tab-places").click();
  await expect(page.getByTestId("day-head").first().getByTestId("wx-chip")).toBeVisible();
});
test("trips: dry days say so without a rain note; chips and notes are readable in light and dark (axe)", async ({ browser }) => {
  test.setTimeout(120000);
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 375, height: 800 } }); const page = await ctx.newPage();
    await seed(page, { start: addDays(today, 3), places: P });
    await mockWeather(page, { fn: (d) => (d === addDays(today, 3) ? DRY(d) : WET(d)) });
    await openTrip(page);
    await expect(page.getByTestId("wx-chip").first()).toBeVisible();
    const heads = page.getByTestId("day-head");
    await expect(heads.first().getByTestId("wx-chip")).toHaveAttribute("data-risk", "dry");
    await expect(heads.first().getByTestId("wx-tip")).toHaveCount(0);
    await expect(heads.nth(1).getByTestId("wx-chip")).toHaveAttribute("data-risk", "storm");
    const r = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.map((v) => v.id + ": " + v.nodes.length), scheme).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `docs/screenshots/weather-trip-${scheme}.png` });
    await ctx.close();
  }
});
test("trips: forecast service down: an honest note, no chips, and the page keeps working", async ({ page }) => {
  await seed(page, { start: addDays(today, 3), places: P });
  await mockWeather(page, { mode: "down" });
  await openTrip(page);
  await expect(page.getByTestId("wx-unavailable")).toContainText("not available right now");
  await expect(page.getByTestId("wx-chip")).toHaveCount(0);
  await page.getByTestId("place-row").first().getByTestId("move-down").click(); // the page still works
  await expect(page.getByTestId("plan-list")).toBeVisible();
});
test("trips: dates beyond 16 days are never sent to the weather service; east-coast trips get seasonal notes", async ({ page: p2 }) => {
  await seed(p2, { start: addDays(today, 60), places: [{ type: "attraction", place_id: "att-trg-007", day: 1 }, { type: "attraction", place_id: "att-trg-006", day: 1 }] });
  await mockWeather(p2, { mode: "ok" });
  await openTrip(p2);
  await expect(p2.getByTestId("wx-beyond")).toBeVisible(); await expect(p2.getByTestId("wx-chip")).toHaveCount(0);
  expect(apiCalls.length).toBe(0); // dates beyond the window are never sent to the weather service
  const month = Number(addDays(today, 60).slice(5, 7));
  if (month >= 11 || month <= 3) await expect(p2.getByTestId("wx-season").first()).toContainText(/monsoon|island/i);
});
test("trips: no start date means no weather requests; privacy and request volume", async ({ page }) => {
  await seed(page, { start: undefined, places: P });
  await mockWeather(page);
  await openTrip(page);
  await expect(page.getByTestId("day-head").first()).toBeVisible(); await page.waitForTimeout(600);
  expect(apiCalls.length).toBe(0); await expect(page.getByTestId("wx-chip")).toHaveCount(0);
  await page.getByTestId("trip-start").fill(addDays(today, 3));
  await expect(page.getByTestId("wx-chip").first()).toBeVisible();
  expect(apiCalls.length).toBeGreaterThanOrEqual(1); expect(apiCalls.length).toBeLessThanOrEqual(4);
  for (const c of apiCalls) {
    const p = new URLSearchParams(c.q);
    expect([...p.keys()].sort()).toEqual(["end", "lat", "lng", "start"]); // nothing else: no trip id, name or user detail
    expect(p.get("lat")).toMatch(/^[0-9]+\.[0-9]{1,3}$/); expect(p.get("lng")).toMatch(/^[0-9]+\.[0-9]{1,3}$/);
  }
  await page.getByTestId("trip-start-clear").click();
  await expect(page.getByTestId("wx-chip")).toHaveCount(0); await expect(page.getByTestId("wx-source")).toHaveCount(0);
});
test("share page: visitors see forecasts on the days with no sign-in; route buttons still work", async ({ page, browser }) => {
  const s = await seed(page, { start: addDays(today, 3), places: P });
  await mockWeather(page);
  const share = await (await page.request.post(`/api/trips/${s.id}/share`, { headers: s.h, data: {} })).json();
  const ctx = await browser.newContext(); const guest = await ctx.newPage(); await mockWeather(guest);
  await guest.goto(share.url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(guest.locator("#title")).toHaveText("Rainy plans");
  await expect(guest.getByTestId("wx-chip").first()).toBeVisible();
  await expect(guest.locator("h3.daylabel").first().getByTestId("wx-chip")).toBeVisible();
  await expect(guest.getByTestId("wx-source")).toContainText("Open-Meteo");
  await expect(guest.getByTestId("route-link").first()).toBeVisible();
  await guest.setViewportSize({ width: 320, height: 700 });
  expect(await guest.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await ctx.close();
});
test("share page: the forecast service being down leaves the page intact", async ({ page, browser }) => {
  const s = await seed(page, { start: addDays(today, 3), places: P });
  const share = await (await page.request.post(`/api/trips/${s.id}/share`, { headers: s.h, data: {} })).json();
  const ctx = await browser.newContext(); const guest = await ctx.newPage();
  await guest.route("**/api/weather*", (r) => r.abort());
  await guest.goto(share.url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(guest.locator("h3.daylabel").first()).toBeVisible(); await expect(guest.getByTestId("wx-chip")).toHaveCount(0);
  await ctx.close();
});
test("language: chip descriptions, notes and notices follow Malay and Chinese", async ({ browser }) => {
  const want = { ms: { aria: /peratus kemungkinan hujan/, notice: /Ramalan daripada Open-Meteo/ }, zh: { aria: /降雨概率/, notice: /天气预报来自 Open-Meteo/ } };
  for (const lang of ["ms", "zh"]) {
    const ctx = await browser.newContext(); await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), ["cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang, setup: "skipped" })]);
    const page = await ctx.newPage(); await prepare(page); await mockPlan(page, CARDS);
    await page.goto("/"); await page.getByTestId("composer").fill("plan melaka"); await page.getByTestId("send").click();
    await expect(page.getByTestId("wx-chip").first()).toHaveAttribute("aria-label", want[lang].aria);
    await expect(page.getByTestId("wx-source")).toContainText(want[lang].notice);
    await expect(page.getByTestId("wx-rearranged")).not.toContainText("To keep outdoor places"); // translated
    await ctx.close();
  }
});

test("forecast strip: big day cards on top in chat and in My trips; tapping a card jumps to that day; phone width, axe", async ({ page }) => {
  await prepare(page); await mockPlan(page, CARDS); await ask(page);
  const cards = page.getByTestId("wx-card");
  await expect(cards).toHaveCount(2);
  await expect(page.getByTestId("wx-strip")).toBeVisible();
  await expect(cards.first()).toContainText("Day 1"); await expect(cards.first()).toContainText("°"); await expect(cards.first()).toContainText("% rain");
  await expect(cards.first()).toHaveAttribute("aria-label", /Day 1, .*percent chance of rain/);
  const box = await cards.first().boundingBox(); expect(box.height).toBeGreaterThanOrEqual(44);
  // strip sits above the first day's cards
  const stripY = (await page.getByTestId("wx-strip").boundingBox()).y, dayY = (await page.getByTestId("day-label").first().boundingBox()).y;
  expect(stripY).toBeLessThan(dayY);
  await cards.nth(1).click();
  await expect(page.getByTestId("day-label").nth(1)).toBeInViewport();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  const r = await new AxeBuilder({ page }).include('[data-testid="wx-strip"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  // My trips
  const p2 = await page.context().newPage();
  await seed(p2, { start: addDays(today, 3), places: P }); await mockWeather(p2); await openTrip(p2);
  await expect(p2.getByTestId("wx-box").getByTestId("wx-card").first()).toBeVisible();
  await expect(p2.getByTestId("wx-box").getByTestId("wx-card")).toHaveCount(2); // only days that have places (the restored chat above has its own strip)
  await p2.screenshot({ path: "docs/screenshots/weather-strip-trip.png" });
  await p2.getByTestId("wx-box").getByTestId("wx-card").nth(1).click();
  await expect(p2.getByTestId("day-head").nth(1)).toBeInViewport();
});
test("forecast strip: no strip without a forecast", async ({ page }) => {
  await prepare(page); await mockPlan(page, { days: [{ day: 1, date: d1, region: "MLK", stops: [A("att-mlk-001", "A Famosa")], meals: [] }], weather: { state: "unavailable", season: [], moved: [] } }); await ask(page);
  await expect(page.getByTestId("wx-strip")).toHaveCount(0);
});

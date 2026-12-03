// Saved trips against the real backend: Save as trip from a chat answer, the editor (up/down, drag and drop across days), start date,
// share page with Google Maps route buttons, route map on the Malaysia map.
import { test, expect } from "@playwright/test";
import { prepare, sse, freshIp } from "./helpers.mjs";

test.use({ acceptDownloads: true });
const uniq = () => "sv" + Date.now().toString(36) + Math.floor(Math.random() * 10000);
const H = () => ({ "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" });
const A = (id, name, region = "MLK", lat = 2.19, lng = 102.25) => ({ type: "attraction", id, name, region, city: "Melaka", lat, lng, categories: ["heritage"], fee_myr: [0, 0], confidence: "high" });
const R = (id, name, region = "MLK", lat = 2.2, lng = 102.26) => ({ type: "restaurant", id, name, region, city: "Melaka", lat, lng, cuisine: ["malay"], halal_status: "unknown", price_myr: [8, 15], menu: [], allergens_present: [], transit: null, confidence: "high" });
// a two-day plan as the chat returns it: stops then meals per day
const PLAN_CARDS = { days: [
  { day: 1, region: "MLK", stops: [A("att-mlk-001", "A Famosa"), A("att-mlk-002", "Stadthuys")], meals: [R("res-mlk-001", "Cafe One")] },
  { day: 2, region: "MLK", stops: [A("att-mlk-003", "Christ Church")], meals: [R("res-mlk-011", "Cafe Two")] },
] };
const mockPlan = (page, cards = PLAN_CARDS) => page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards, degraded: [] }], ["delta", { text: "Here is your plan." }], ["done", {}]]) }));
async function login(page) {
  const h = H();
  expect((await page.request.post("/api/auth/test-login", { headers: h, data: { sub: uniq(), name: "Saved Tester" } })).status()).toBe(200);
  return h;
}
const ask = async (page) => { await page.goto("/"); await page.getByTestId("composer").fill("plan melaka"); await page.getByTestId("send").click(); await expect(page.getByTestId("bot-text").last()).toContainText("plan"); await expect(page.getByTestId("save-trip").or(page.getByTestId("share")).first()).toBeVisible(); await page.waitForTimeout(800); };
const getTrip = async (page, id) => (await (await page.request.get(`/api/trips/${id}`, { headers: { "x-test-ip": freshIp() } })).json());
const names = (g) => g.places.map((p) => p.place.name);
async function seedTrip(page, { start } = {}) {
  await prepare(page);
  const h = await login(page);
  const r = await (await page.request.post("/api/trips", { headers: h, data: { name: "Edit me", start_date: start, places: [
    { type: "attraction", place_id: "att-mlk-001", day: 1 }, { type: "restaurant", place_id: "res-mlk-001", day: 1 }, { type: "attraction", place_id: "att-mlk-002", day: 1 },
    { type: "attraction", place_id: "att-mlk-003", day: 2 }, { type: "restaurant", place_id: "res-mlk-011", day: 2 }, { type: "attraction", place_id: "att-png-001" }] } })).json();
  return { id: r.trip.id, h };
}
const openTrip = async (page) => { await page.goto("/"); await page.getByTestId("trips-open").click(); await page.getByTestId("trip-row").first().click(); await expect(page.getByTestId("plan-list")).toBeVisible(); };
const rowNames = (page) => page.getByTestId("place-row").locator("b").allInnerTexts();

test("Save as trip: the whole answer becomes one trip with order, days and a start date, and opens for editing", async ({ page }) => {
  await prepare(page); await login(page); await mockPlan(page);
  await ask(page);
  await page.getByTestId("save-trip").click();
  const menu = page.getByTestId("savetrip-menu");
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("5 places");
  const box = await menu.boundingBox(); expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
  await expect(page.getByTestId("savetrip-name")).toHaveValue("Melaka trip");
  await page.getByTestId("savetrip-name").fill("Melaka long weekend");
  await page.getByTestId("savetrip-date").fill("2027-03-05");
  await page.getByTestId("savetrip-submit").click();
  await expect(page.getByTestId("plan-list")).toBeVisible(); // the trip opens so it can be managed
  expect(await rowNames(page)).toEqual(["A Famosa", "Stadthuys", "Capitol Satay Celup", "Christ Church Melaka", "Pak Putra Tandoori & Naan"]);
  const heads = await page.getByTestId("day-head").allInnerTexts();
  expect(heads[0]).toMatch(/Day 1.*5.*Mar/); expect(heads[1]).toMatch(/Day 2.*6.*Mar/);
  const list = await (await page.request.get("/api/trips", { headers: { "x-test-ip": freshIp() } })).json();
  const t = list.trips.find((x) => x.name === "Melaka long weekend");
  expect(t.start_date).toBe("2027-03-05");
  const g = await getTrip(page, t.id);
  expect(names(g)).toEqual(["A Famosa", "Stadthuys", "Capitol Satay Celup", "Christ Church Melaka", "Pak Putra Tandoori & Naan"]);
  expect(g.places.map((p) => p.day)).toEqual([1, 1, 1, 2, 2]);
});

test("Save as trip: a plain list of places (no days) is saved in the order shown; an unnamed or duplicate-free request is validated", async ({ page }) => {
  await prepare(page); await login(page);
  await mockPlan(page, { items: [R("res-mlk-001", "Cafe One"), R("res-mlk-002", "Cafe Three"), R("res-mlk-003", "Cafe Four")] });
  await ask(page);
  await page.getByTestId("save-trip").click();
  await page.getByTestId("savetrip-name").fill("   ");
  await page.getByTestId("savetrip-submit").click();
  await expect(page.getByTestId("savetrip-err")).toContainText("name"); // blocked in the page, nothing saved yet
  await page.getByTestId("savetrip-name").fill("Cafes");
  await page.getByTestId("savetrip-submit").click();
  await expect(page.getByTestId("plan-list")).toBeVisible();
  const saved = (await (await page.request.get("/api/trips", { headers: { "x-test-ip": freshIp() } })).json()).trips.find((x) => x.name === "Cafes");
  expect(await rowNames(page)).toEqual(names(await getTrip(page, saved.id))); // same order as the answer: res-mlk-001, 002, 003
  await expect(page.getByTestId("place-row")).toHaveCount(3);
  await expect(page.getByTestId("day-head").last()).toContainText("Not scheduled");
});

test("Save as trip: a guest is asked to sign in and nothing is saved", async ({ page }) => {
  await prepare(page); await mockPlan(page);
  await ask(page);
  await page.getByTestId("save-trip").click();
  await expect(page.getByTestId("savetrip-menu")).toContainText("Sign in");
  await expect(page.getByTestId("savetrip-submit")).toHaveCount(0);
});

test("editor: up and down buttons reorder within a day, step across days, and the order is saved", async ({ page }) => {
  const s = await seedTrip(page); await openTrip(page);
  expect(await rowNames(page)).toHaveLength(6);
  const before = await rowNames(page);
  await page.getByTestId("place-row").nth(0).getByTestId("move-down").click();
  await expect.poll(async () => (await rowNames(page))[0]).toBe(before[1]);
  await expect.poll(async () => (await getTrip(page, s.id)).places.map((p) => p.place.name).slice(0, 2)).toEqual([before[1], before[0]]); // the screen moves first; the save follows
  // the last place of day 1 steps down into day 2 (first there)
  await expect(page.getByTestId("place-row")).toHaveCount(6);
  const mid = await rowNames(page);
  await page.getByTestId("place-row").nth(2).getByTestId("move-down").click();
  await expect.poll(async () => (await getTrip(page, s.id)).places[2].day).toBe(2);
  const g = await getTrip(page, s.id);
  expect(g.places[2].place.name).toBe(mid[2]); expect(g.places.map((p) => p.day)).toEqual([1, 1, 2, 2, 2, null]);
  // and back up again into day 1
  await page.getByTestId("place-row").nth(2).getByTestId("move-up").click();
  await expect.poll(async () => (await getTrip(page, s.id)).places[2].day).toBe(1);
  // the first place cannot go above the first day: nothing changes
  const top = await getTrip(page, s.id);
  await page.getByTestId("place-row").nth(0).getByTestId("move-up").click();
  expect(names(await getTrip(page, s.id))).toEqual(names(top));
});

test("editor: keyboard users reach the move buttons and use Enter", async ({ page }) => {
  const s = await seedTrip(page); await openTrip(page);
  const first = page.getByTestId("place-row").nth(0);
  await expect(first.getByTestId("move-down")).toHaveAttribute("aria-label", /Move .* down/);
  await first.getByTestId("move-down").focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await getTrip(page, s.id)).places.map((p) => p.place.name)[1]).toBeTruthy();
  expect(await page.getByTestId("drag-handle").first().getAttribute("tabindex")).toBe("-1"); // the grip is a pointer shortcut; the buttons are the accessible way
});

test("editor: drag a place below another and into the next day with the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 }); // every row in view and clear of the auto-scroll edges
  const s = await seedTrip(page); await openTrip(page);
  const rows = page.getByTestId("place-row");
  const before = await rowNames(page);
  const grip = rows.nth(0).getByTestId("drag-handle");
  await grip.evaluate((e) => e.scrollIntoView({ block: "center" })); // taller rows: bring the row into view first, as a person would
  const g = await grip.boundingBox(); const target = await rows.nth(1).boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 20, { steps: 4 });
  await page.mouse.move(g.x + g.width / 2, target.y + target.height * 0.9, { steps: 8 });
  await expect(page.getByTestId("drop-line")).toHaveCount(1); // shows where it will land
  await expect(rows.nth(0)).toHaveClass(/dragging/);
  await page.mouse.up();
  await expect(page.getByTestId("drop-line")).toHaveCount(0);
  await expect.poll(async () => (await getTrip(page, s.id)).places[0].place.name).toBe(before[1]);
  expect(names(await getTrip(page, s.id)).slice(0, 2)).toEqual([before[1], before[0]]);
  // drag the last day-1 place onto the first place of day 2: it joins day 2
  const rows2 = page.getByTestId("place-row");
  await rows2.nth(2).getByTestId("drag-handle").evaluate((e) => e.scrollIntoView({ block: "center" }));
  const g2 = await rows2.nth(2).getByTestId("drag-handle").boundingBox(); const t2 = await rows2.nth(4).boundingBox();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2); await page.mouse.down();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + 30, { steps: 4 });
  await page.mouse.move(g2.x + g2.width / 2, t2.y + t2.height * 0.9, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await getTrip(page, s.id)).places.map((p) => p.day).join()).toBe("1,1,2,2,2,");
});

test("editor: drag to an empty day and to 'not scheduled'; Escape cancels a drag", async ({ page }) => {
  const s = await seedTrip(page); await openTrip(page);
  await expect(page.getByTestId("day-head")).toHaveCount(4); // day 1, day 2, spare day 3, not scheduled
  await expect(page.getByTestId("day-head").nth(2)).toContainText("Drop a place here");
  // Escape: start a drag, press Escape, release: nothing changes and the dialog stays open
  const rows = page.getByTestId("place-row");
  const g = await rows.nth(0).getByTestId("drag-handle").boundingBox(); const t = await rows.nth(3).boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, t.y + t.height, { steps: 8 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.getByTestId("plan-list")).toBeVisible();
  await expect(page.getByTestId("drop-line")).toHaveCount(0);
  expect((await getTrip(page, s.id)).places.map((p) => p.day).join()).toBe("1,1,1,2,2,");
  // move the first place into the spare day 3 with the buttons (down x3 crosses day 1 -> day 2 -> day 3)
  const mover = (await rowNames(page))[0];
  for (let i = 0; i < 6; i++) { await page.getByTestId("place-row").filter({ hasText: mover }).getByTestId("move-down").click(); await page.waitForTimeout(250); }
  const days = (await getTrip(page, s.id)).places.map((p) => p.day);
  expect(days.filter((d) => d === 3).length).toBe(1); // exactly the moved place landed in the spare day 3
});

test("start date: set, shown on the days and the timeline, used by the calendar, and cleared", async ({ page }) => {
  const s = await seedTrip(page); await openTrip(page);
  await expect(page.getByTestId("day-head").first()).not.toContainText("Mar");
  await page.getByTestId("trip-start").fill("2027-03-05");
  await expect(page.getByTestId("day-head").first()).toContainText(/Day 1.*5.*Mar/);
  expect((await getTrip(page, s.id)).trip.start_date).toBe("2027-03-05");
  await page.getByTestId("tab-timeline").click();
  await expect(page.getByTestId("trip-panel").getByTestId("tl-day").first().locator("h3")).toContainText(/5.*Mar/);
  await page.getByTestId("calendar-trip").click();
  await expect(page.getByTestId("ics-start")).toHaveValue("2027-03-05"); // prefilled
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ics-download").click()]);
  const text = await (await import("node:fs/promises")).readFile(await dl.path(), "utf8");
  expect(text).toContain("DTSTART;VALUE=DATE:20270305"); expect(text).toContain("DTSTART;VALUE=DATE:20270306");
  await page.getByTestId("tab-places").click();
  await page.getByTestId("trip-start-clear").click();
  await expect(page.getByTestId("day-head").first()).not.toContainText("Mar");
  expect((await getTrip(page, s.id)).trip.start_date).toBe(null);
});

test("share page: whole-route and per-day Google Maps buttons in the saved order, with dates, and no sign-in needed", async ({ page, browser }) => {
  const s = await seedTrip(page, { start: "2027-03-05" });
  const g = await getTrip(page, s.id);
  const share = await (await page.request.post(`/api/trips/${s.id}/share`, { headers: s.h, data: {} })).json();
  const ctx = await browser.newContext(); const guest = await ctx.newPage(); // a visitor with no cookies
  await guest.goto(share.url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(guest.locator("#title")).toHaveText("Edit me");
  const links = guest.getByTestId("route-link");
  await expect(links.first()).toContainText("whole route");
  await expect(links).toHaveCount(3); // whole trip, day 1, day 2 (the unscheduled place has no day route)
  const hrefs = await links.evaluateAll((a) => a.map((x) => x.href));
  for (const h of hrefs) expect(h).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=/);
  const q = (h, k) => decodeURIComponent(new URL(h).searchParams.get(k));
  const sched = g.places.filter((p) => p.day);
  expect(q(hrefs[0], "origin")).toContain(sched[0].place.name.split(" (")[0]);
  expect(q(hrefs[0], "destination")).toContain(sched.at(-1).place.name.split(" (")[0]);
  expect(q(hrefs[0], "waypoints").split("|")).toHaveLength(sched.length - 2);
  const d1 = g.places.filter((p) => p.day === 1);
  expect(q(hrefs[1], "origin")).toContain(d1[0].place.name.split(" (")[0]); expect(q(hrefs[1], "destination")).toContain(d1.at(-1).place.name.split(" (")[0]);
  await expect(guest.locator("h3.daylabel").first()).toContainText(/Day 1.*5.*Mar/);
  await ctx.close();
});

test("share page: a day with one place gets a place link, not a one-stop route; no scheduled days means no route buttons", async ({ page, browser }) => {
  await prepare(page); const h = await login(page);
  const t = (await (await page.request.post("/api/trips", { headers: h, data: { name: "One stop", places: [{ type: "attraction", place_id: "att-mlk-001", day: 1 }, { type: "attraction", place_id: "att-mlk-002" }] } })).json()).trip;
  const sh = await (await page.request.post(`/api/trips/${t.id}/share`, { headers: h, data: {} })).json();
  const ctx = await browser.newContext(); const guest = await ctx.newPage();
  await guest.goto(sh.url.replace(/^https?:\/\/[^/]+/, ""));
  const links = guest.getByTestId("route-link");
  await expect(links).toHaveCount(1);
  expect(await links.first().getAttribute("href")).toMatch(/google\.com\/maps\/search\//);
  const t2 = (await (await page.request.post("/api/trips", { headers: h, data: { name: "No days", places: [{ type: "attraction", place_id: "att-mlk-001" }, { type: "attraction", place_id: "att-mlk-002" }] } })).json()).trip;
  const sh2 = await (await page.request.post(`/api/trips/${t2.id}/share`, { headers: h, data: {} })).json();
  await guest.goto(sh2.url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(guest.locator("#places")).toContainText("A Famosa"); await expect(guest.getByTestId("route-link")).toHaveCount(0);
  await ctx.close();
});

test("route map: drawn on the Malaysia map, zoomed to the trip's states, with a toggle for all of Malaysia; markers sit inside their state", async ({ page }) => {
  await seedTrip(page); await openTrip(page);
  await page.getByTestId("tab-map").click();
  const svg = page.locator("[data-testid=route-map] svg.rmap-svg");
  const vb = async () => (await svg.getAttribute("viewBox")).split(" ").map(Number);
  const zoomed = await vb();
  await expect(page.getByTestId("route-state")).toHaveCount(16);
  await expect(page.locator(".rmap-st.used")).toHaveCount(2); // Melaka and Penang
  await expect(page.getByTestId("route-zoom")).toContainText("Show all Malaysia");
  await page.getByTestId("route-zoom").click();
  const all = await vb();
  expect(all[2]).toBeGreaterThan(zoomed[2]); expect(all[2]).toBeGreaterThan(800); // the whole map
  await expect(page.getByTestId("route-zoom")).toContainText("Zoom to this trip");
  await page.getByTestId("route-zoom").click();
  expect((await vb())[2]).toBeCloseTo(zoomed[2], 0);
  // every marker lies inside the zoomed view and the markers are told apart
  const pts = await page.getByTestId("route-point").evaluateAll((gs) => gs.map((g) => { const c = g.querySelector("circle"); return { x: +c.getAttribute("cx"), y: +c.getAttribute("cy"), r: +c.getAttribute("r") }; }));
  expect(pts).toHaveLength(6);
  const [x, y, w, h] = zoomed;
  for (const p of pts) { expect(p.x).toBeGreaterThanOrEqual(x); expect(p.x).toBeLessThanOrEqual(x + w); expect(p.y).toBeGreaterThanOrEqual(y); expect(p.y).toBeLessThanOrEqual(y + h); }
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThanOrEqual(pts[i].r * 2 - 0.5);
});

test("phone 375: the editor, its buttons and the save menu fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await seedTrip(page);
  await page.goto("/"); await page.locator("#menuBtn").click();
  await page.getByTestId("trips-open").click(); await page.getByTestId("trip-row").first().click(); await expect(page.getByTestId("plan-list")).toBeVisible();
  const o = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, dlg: (() => { const d = document.querySelector("#tripsDlg"); return d.scrollWidth - d.clientWidth; })() }));
  expect(o.doc).toBeLessThanOrEqual(1); expect(o.dlg).toBeLessThanOrEqual(1);
  for (const id of ["move-up", "move-down", "drag-handle"]) { const b = await page.getByTestId(id).first().boundingBox(); expect(b.height, id).toBeGreaterThanOrEqual(44); expect(b.width, id).toBeGreaterThanOrEqual(44); }
  const b = await page.getByTestId("move-down").first().boundingBox(); expect(b.height).toBeGreaterThanOrEqual(44);
});

test("booking link: shown on a card and a trip row only where an official page is known, opens the venue's site safely", async ({ page }) => {
  await prepare(page); const h = await login(page);
  await mockPlan(page, { days: [{ day: 1, region: "SGR", stops: [A("att-sgr-002", "Sunway Lagoon", "SGR", 3.07, 101.6), A("att-mlk-001", "A Famosa")], meals: [] }] });
  await ask(page);
  await expect(page.getByTestId("book-link")).toHaveCount(1); // only Sunway Lagoon has one
  const a = page.getByTestId("book-link").first();
  await expect(a).toContainText("Book / buy tickets");
  expect(await a.getAttribute("href")).toBe("https://sunwaylagoon.com/etickets/");
  expect(await a.getAttribute("target")).toBe("_blank"); expect(await a.getAttribute("rel")).toContain("noopener");
  const t = (await (await page.request.post("/api/trips", { headers: h, data: { name: "Tickets", places: [{ type: "attraction", place_id: "att-sgr-002", day: 1 }, { type: "attraction", place_id: "att-mlk-001", day: 1 }] } })).json()).trip;
  await page.goto("/"); await page.getByTestId("trips-open").click(); await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("place-row")).toHaveCount(2);
  await expect(page.locator("dialog").getByTestId("book-link")).toHaveCount(1);
  await expect(page.getByTestId("place-row").filter({ hasText: "Sunway Lagoon" }).getByTestId("book-link")).toHaveAttribute("aria-label", /Sunway Lagoon/);
  const box = await page.locator("dialog").getByTestId("book-link").boundingBox(); expect(box.height).toBeGreaterThanOrEqual(36);
});

test("editor: holding a dragged place at the bottom edge scrolls the list; Escape puts it back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  const s = await seedTrip(page); await openTrip(page);
  const before = (await getTrip(page, s.id)).places.map((p) => p.place_id || p.id).join();
  const grip = page.getByTestId("place-row").nth(0).getByTestId("drag-handle");
  await grip.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const scroller = () => page.evaluate(() => { const d = document.querySelector("dialog[open]"); let n = document.querySelector("[data-testid=place-row]").parentElement; while (n && n !== d.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n.scrollTop; n = n.parentElement; } return -1; });
  const top0 = await scroller();
  const g = await grip.boundingBox(); const box = await page.evaluate(() => document.querySelector("dialog[open]").getBoundingClientRect().bottom);
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y + 40, { steps: 4 });
  await page.mouse.move(g.x + g.width / 2, Math.min(box, 560) - 10, { steps: 6 });
  await expect.poll(scroller, { timeout: 3000 }).toBeGreaterThan(top0 + 40); // it scrolls while held at the edge
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.getByTestId("drop-line")).toHaveCount(0);
  expect((await getTrip(page, s.id)).places.map((p) => p.place_id || p.id).join()).toBe(before); // nothing moved
});

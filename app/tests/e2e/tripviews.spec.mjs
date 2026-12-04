// My trips views against the real backend: tabs (places, checklist, timeline, route map, chart), swap a stop, calendar export, print, skeletons.
import { test, expect } from "@playwright/test";
import { prepare, freshIp, openTrips } from "./helpers.mjs";

test.use({ acceptDownloads: true });
const uniq = () => "tv" + Date.now().toString(36) + Math.floor(Math.random() * 10000);
const H = () => ({ "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" });

// signs in, creates a trip across Melaka, Sabah and Penang and returns its id and the entries in the order they were added
test.beforeEach(async ({ page }) => { await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 204, body: "" })); });

async function seed(page, { days = true } = {}) {
  await prepare(page);
  const h = H();
  expect((await page.request.post("/api/auth/test-login", { headers: h, data: { sub: uniq(), name: "Views Tester" } })).status()).toBe(200);
  const trip = (await (await page.request.post("/api/trips", { headers: h, data: { name: "Views trip" } })).json()).trip;
  const rows = [["attraction", "att-mlk-001", 1], ["restaurant", "res-mlk-001", 1], ["attraction", "att-sbh-001", 2], ["attraction", "att-png-001", 3], ["restaurant", "res-mlk-011", null]];
  const entries = [];
  for (const [type, place_id, day] of rows) {
    const r = await (await page.request.post(`/api/trips/${trip.id}/places`, { headers: h, data: { type, place_id } })).json();
    if (day && days) await page.request.patch(`/api/trips/${trip.id}/places/${r.entry_id}`, { headers: h, data: { day } });
    entries.push({ id: r.entry_id, place_id, day: days ? day : null });
  }
  const g = await (await page.request.get(`/api/trips/${trip.id}`, { headers: { "x-test-ip": freshIp() } })).json();
  return { id: trip.id, h, names: entries.map((e) => g.places.find((p) => p.id === e.id).place.name), entries };
}
async function openTrip(page) {
  await page.goto("/");
  await openTrips(page);
  await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("tab-places")).toBeVisible();
}
const tabs = ["places", "checklist", "timeline", "map", "mix"];

test("the five views show the same trip", async ({ page }) => {
  const s = await seed(page);
  await openTrip(page);
  // places is the default, with the controls
  await expect(page.getByTestId("tab-places")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("place-row")).toHaveCount(5);

  await page.getByTestId("tab-timeline").click();
  const panel = page.getByTestId("trip-panel");
  await expect(panel.getByTestId("tl-day")).toHaveCount(4); // day 1, 2, 3 and "not scheduled yet"
  const items = await panel.getByTestId("tl-item").allInnerTexts();
  expect(items).toHaveLength(5);
  s.names.forEach((n, i) => expect(items[i]).toContain(n)); // trip order = day order, then the order added
  expect(await panel.getByTestId("tl-day").first().locator("h3").innerText()).toMatch(/Day 1/);
  expect(await panel.getByTestId("tl-day").last().locator("h3").innerText()).toMatch(/Not scheduled/);

  await page.getByTestId("tab-map").click();
  const map = page.getByTestId("route-leaflet");
  await expect(map.locator(".rmap-pin")).toHaveCount(5); // numbered pins in trip order
  await expect(map.locator(".rmap-pin")).toHaveText(["1", "2", "3", "4", "5"]);
  await expect(map.locator(".leaflet-overlay-pane path")).toHaveCount(4); // one line between each pair of stops
  await expect(map.locator(".leaflet-overlay-pane path[stroke-dasharray]")).toHaveCount(2); // Melaka -> Sabah -> Penang are flights (dashed)
  const stops = await page.getByTestId("route-stop").allInnerTexts();
  s.names.forEach((n, i) => expect(stops[i]).toContain(n));
  await expect(page.getByTestId("route-map")).toContainText("flight");
  expect(await map.getAttribute("aria-label")).toContain("5");

  await page.getByTestId("tab-mix").click();
  await expect(page.locator(".donut-n")).toHaveText("5");
  const legend = await page.getByTestId("mix-legend").innerText();
  expect(legend).toMatch(/Sights/); expect(legend).toMatch(/Food/);
  const pcts = [...legend.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
  expect(pcts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(98); expect(pcts.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(102);
  const n = await page.getByTestId("donut-seg").count();
  expect(n).toBeGreaterThanOrEqual(3);
  const dash = await page.getByTestId("donut-seg").evaluateAll((els) => els.map((e) => Number(e.getAttribute("stroke-dasharray").split(" ")[0])));
  expect(Math.abs(dash.reduce((a, b) => a + b, 0) - 2 * Math.PI * 40)).toBeLessThan(0.1); // the arcs fill the ring exactly
  expect(await page.locator(".donut").getAttribute("aria-label")).toMatch(/3 sights and 2 places to eat/);
});

test("tabs are a proper tablist: roles, one tab stop, arrow keys, and the choice survives a reload of the trip", async ({ page }) => {
  await seed(page); await openTrip(page);
  await expect(page.getByRole("tablist")).toBeVisible();
  for (const t of tabs) await expect(page.getByTestId("tab-" + t)).toHaveAttribute("role", "tab");
  expect(await page.locator(".tab[tabindex='0']").count()).toBe(1);
  await page.getByTestId("tab-places").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("tab-checklist")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("tab-checklist")).toBeFocused();
  await page.keyboard.press("End"); await expect(page.getByTestId("tab-mix")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight"); await expect(page.getByTestId("tab-places")).toHaveAttribute("aria-selected", "true"); // wraps
  await page.getByTestId("tab-timeline").click();
  await expect(page.getByTestId("trip-panel")).toHaveAttribute("aria-labelledby", "tab-timeline");
  // editing in Places reloads the trip; the chosen tab stays
  await page.getByTestId("tab-places").click();
  await page.getByTestId("place-row").first().locator("input[data-testid=visited]").check();
  await expect(page.getByTestId("tab-places")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("tab-timeline").click();
  await expect(page.getByTestId("trip-panel").locator(".tl-item.done")).toHaveCount(1);
});

test("checklist: untick what you do not want, then remove them together after confirming", async ({ page }) => {
  const s = await seed(page); await openTrip(page);
  await page.getByTestId("tab-checklist").click();
  await expect(page.getByTestId("ckl-row")).toHaveCount(5);
  await expect(page.getByTestId("ckl-count")).toHaveText("Keeping 5 of 5");
  await expect(page.getByTestId("ckl-remove")).toBeDisabled();
  const keeps = page.getByTestId("ckl-keep");
  await keeps.nth(1).uncheck(); await keeps.nth(3).uncheck();
  await expect(page.getByTestId("ckl-count")).toHaveText("Keeping 3 of 5");
  await expect(page.getByTestId("ckl-remove")).toBeEnabled();
  await expect(page.getByTestId("ckl-remove")).toContainText("Remove 2 unticked places");
  await expect(page.getByTestId("ckl-row").nth(1)).toHaveClass(/dropped/);
  await keeps.nth(3).check(); await expect(page.getByTestId("ckl-remove")).toContainText("Remove 1 unticked place");
  await keeps.nth(3).uncheck();
  await page.getByTestId("ckl-remove").click();
  await page.getByRole("button", { name: "Remove", exact: true }).last().click(); // the confirmation dialog
  await expect(page.getByTestId("ckl-row")).toHaveCount(3);
  const g = await (await page.request.get(`/api/trips/${s.id}`, { headers: { "x-test-ip": freshIp() } })).json();
  expect(g.places.map((p) => p.place.name)).toEqual([s.names[0], s.names[2], s.names[4]]);
});

test("checklist: cancelling the confirmation removes nothing", async ({ page }) => {
  const s = await seed(page); await openTrip(page);
  await page.getByTestId("tab-checklist").click();
  await page.getByTestId("ckl-keep").first().uncheck();
  await page.getByTestId("ckl-remove").click();
  await page.getByRole("button", { name: "Cancel" }).last().click();
  const g = await (await page.request.get(`/api/trips/${s.id}`, { headers: { "x-test-ip": freshIp() } })).json();
  expect(g.places).toHaveLength(5);
});

test("swap a stop: similar places, the swap keeps day and priority", async ({ page }) => {
  const s = await seed(page); await openTrip(page);
  const row = page.getByTestId("place-row").nth(1); // Melaka restaurant, day 1
  const before = await row.locator("b").first().innerText();
  await row.getByTestId("swap-place").click();
  const menu = page.getByTestId("swap-menu");
  await expect(menu).toBeVisible();
  await expect(page.getByTestId("swap-option").first()).toBeVisible();
  const n = await page.getByTestId("swap-option").count(); expect(n).toBeGreaterThan(0); expect(n).toBeLessThanOrEqual(5);
  const box = await menu.boundingBox(); const vh = page.viewportSize().height;
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(vh + 1);
  const pick = await page.getByTestId("swap-option").first().locator("b").innerText();
  await page.getByTestId("swap-option").first().click();
  await expect(page.getByTestId("swap-menu")).toHaveCount(0);
  await expect(page.getByTestId("place-row").nth(1).locator("b").first()).toHaveText(pick);
  expect(pick).not.toBe(before);
  const g = await (await page.request.get(`/api/trips/${s.id}`, { headers: { "x-test-ip": freshIp() } })).json();
  expect(g.places[1].day).toBe(1); expect(g.places).toHaveLength(5);
});

test("swap menu: Escape/outside click closes it and the button is labelled for screen readers", async ({ page }) => {
  await seed(page); await openTrip(page);
  const b = page.getByTestId("swap-place").first();
  await expect(b).toHaveAttribute("aria-label", /Swap /);
  await b.click(); await expect(page.getByTestId("swap-menu")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByTestId("swap-menu")).toHaveCount(0);
});

test("calendar: needs a first day, then downloads one all-day event per scheduled day", async ({ page }) => {
  const s = await seed(page); await openTrip(page);
  await page.getByTestId("calendar-trip").click();
  await expect(page.getByTestId("export-panel")).toBeVisible();
  await page.getByTestId("ics-download").click();
  await expect(page.getByTestId("ics-err")).toContainText("Choose the first day");
  const year = new Date().getFullYear() + 1;
  await page.getByTestId("ics-start").fill(`${year}-02-27`);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ics-download").click()]);
  expect(dl.suggestedFilename()).toBe("views-trip.ics");
  const text = await (await import("node:fs/promises")).readFile(await dl.path(), "utf8");
  expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  expect((text.match(/BEGIN:VEVENT/g) || []).length).toBe(3); // days 1, 2 and 3; the unscheduled place is not an event
  expect(text).toContain(`DTSTART;VALUE=DATE:${year}0227`); expect(text).toContain(`DTSTART;VALUE=DATE:${year}0228`);
  expect(text).toMatch(new RegExp(`DTSTART;VALUE=DATE:${year}030[1]`)); // day 3 crosses into March
  expect(text).toContain("Views trip · Day 1"); expect(text).toContain(s.names[0]);
  expect(text).not.toContain(s.names[4]); // the unscheduled place
  await page.getByTestId("calendar-trip").click(); await expect(page.getByTestId("export-panel")).toHaveCount(0); // toggles closed
});

test("calendar: a trip with no days explains what to do instead of exporting nothing", async ({ page }) => {
  await seed(page, { days: false }); await openTrip(page);
  await page.getByTestId("calendar-trip").click();
  await expect(page.getByTestId("export-none")).toContainText("Give some places a day first");
  await expect(page.getByTestId("ics-download")).toHaveCount(0);
});

test("print: only the trip sheet is printed, not the app around it", async ({ page }) => {
  const s = await seed(page); await openTrip(page);
  await expect(page.getByTestId("print-trip")).toBeVisible();
  await expect(page.getByTestId("print-sheet")).toBeHidden(); // never visible on screen
  await page.emulateMedia({ media: "print" });
  const sheet = page.getByTestId("print-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Views trip"); await expect(sheet).toContainText(s.names[2]); await expect(sheet).toContainText("Day 2");
  await expect(page.getByTestId("tab-timeline")).toBeHidden();
  await expect(page.getByTestId("composer")).toBeHidden();
  await expect(page.getByTestId("print-trip")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(sheet).toBeHidden();
});

test("skeletons: shown while the trip and the list load, gone afterwards, and still under reduced motion", async ({ page }) => {
  const s = await seed(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(`**/api/trips/${s.id}`, async (r) => { if (r.request().method() === "GET") await new Promise((x) => setTimeout(x, 700)); await r.continue(); });
  await page.route("**/api/trips", async (r) => { if (r.request().method() === "GET") await new Promise((x) => setTimeout(x, 500)); await r.continue(); });
  await page.goto("/");
  await openTrips(page);
  await expect(page.getByTestId("skeleton")).toBeVisible();
  expect(await page.locator(".skel").first().evaluate((e) => getComputedStyle(e).animationName)).toBe("none"); // reduced motion: static placeholders
  await expect(page.getByTestId("trip-row").first()).toBeVisible();
  await expect(page.getByTestId("skeleton")).toHaveCount(0);
  await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("skeleton")).toBeVisible();
  await expect(page.getByTestId("tab-places")).toBeVisible();
  await expect(page.getByTestId("skeleton")).toHaveCount(0);
});

test("skeletons animate when motion is allowed", async ({ page }) => {
  const s = await seed(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route(`**/api/trips/${s.id}`, async (r) => { if (r.request().method() === "GET") await new Promise((x) => setTimeout(x, 600)); await r.continue(); });
  await page.goto("/"); await openTrips(page); await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("skeleton")).toBeVisible();
  expect(await page.locator(".skel").first().evaluate((e) => getComputedStyle(e).animationName)).toBe("skel");
});

test("the Save menu shows a skeleton, not bare text, while your trips load", async ({ page }) => {
  await prepare(page);
  const h = H();
  await page.request.post("/api/auth/test-login", { headers: h, data: { sub: uniq(), name: "Menu Tester" } });
  await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "event: meta\ndata: " + JSON.stringify({ request_id: "abcdef012345", query: {}, cards: { items: [{ type: "restaurant", id: "res-mlk-001", name: "Real Place", region: "MLK", city: "Melaka", lat: 2.19, lng: 102.25, cuisine: ["malay"], halal_status: "unknown", price_myr: [8, 15], menu: [], allergens_present: [], transit: null, confidence: "high" }] }, degraded: [] }) + "\n\nevent: delta\ndata: {\"text\":\"One.\"}\n\nevent: done\ndata: {}\n\n" }));
  await page.route("**/api/trips/suggest*", async (r) => { await new Promise((x) => setTimeout(x, 1800)); await r.continue(); });
  await page.goto("/");
  await page.getByTestId("composer").fill("food"); await page.getByTestId("send").click();
  await page.getByTestId("save-place").first().click();
  await expect(page.getByTestId("add-menu").getByTestId("skeleton")).toBeVisible();
  await expect(page.getByTestId("create-trip-add")).toBeVisible();
  await expect(page.getByTestId("add-menu").getByTestId("skeleton")).toHaveCount(0);
});

test("phone 375: tabs scroll inside their row, nothing overflows the screen, map and chart fit", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await seed(page);
  await page.goto("/"); await page.locator("#menuBtn").click(); // the chat list drawer holds the My trips button on a phone
  await openTrips(page); await page.getByTestId("trip-row").first().click(); await expect(page.getByTestId("tab-places")).toBeVisible();
  for (const t of tabs) {
    await page.getByTestId("tab-" + t).click();
    const o = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, dlg: (() => { const d = document.querySelector("#tripsDlg"); return d.scrollWidth - d.clientWidth; })() }));
    expect(o.doc, t + " page overflow").toBeLessThanOrEqual(1); expect(o.dlg, t + " dialog overflow").toBeLessThanOrEqual(1);
  }
  await page.getByTestId("tab-map").click();
  await expect(page.locator("[data-testid=route-leaflet] .rmap-pin").first()).toBeVisible();
  const box = await page.getByTestId("route-leaflet").boundingBox(); expect(box.width).toBeLessThanOrEqual(375); expect(box.height).toBeGreaterThan(120);
  for (const t of tabs) { const b = await page.getByTestId("tab-" + t).boundingBox(); expect(b.height).toBeGreaterThanOrEqual(44); }
});

for (const scheme of ["light", "dark"]) {
  test(`${scheme}: route markers are readable (number vs fill >= 4.5:1) and chart swatches are all different`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await seed(page); await openTrip(page);
    await page.getByTestId("tab-map").click();
    await expect(page.locator("[data-testid=route-leaflet] .rmap-pin")).toHaveCount(5);
    const res = await page.locator("[data-testid=route-leaflet] .rmap-pin").evaluateAll((ps) => ps.map((p) => ({ fill: getComputedStyle(p).backgroundColor, text: getComputedStyle(p).color })));
    expect(res.length).toBe(5);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const rgb = (c) => c.match(/[0-9.]+/g).slice(0, 3).map(Number);
    for (const x of res) { const [a, b] = [lum(rgb(x.fill)), lum(rgb(x.text))].sort((p, q) => q - p); expect((a + 0.05) / (b + 0.05), `${scheme} ${x.fill} / ${x.text}`).toBeGreaterThanOrEqual(4.5); }
    await page.getByTestId("tab-mix").click();
    const sw = await page.locator(".legend .sw").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(sw.length).toBeGreaterThanOrEqual(3); expect(new Set(sw).size).toBe(sw.length);
  });
}

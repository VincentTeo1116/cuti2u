// R35: "Open in Maps" searches by name + city centred on our coordinates, for single places and for route days.
import { test, expect } from "@playwright/test";
import { prepare, sse, freshIp } from "./helpers.mjs";

const KL1 = { type: "restaurant", id: "res-kul-001", name: "Wong Ah Wah Restaurant (Jalan Alor)", region: "KUL", city: "Kuala Lumpur", lat: 3.1459, lng: 101.7088, cuisine: ["chinese"], halal_status: "non_halal", price_myr: [20, 40], menu: [], allergens_present: [], confidence: "high" };
const H = () => ({ "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" });

test("a place card links to a name + city search centred on the coordinates", async ({ page }) => {
  await prepare(page);
  await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [KL1] }, degraded: [] }], ["delta", { text: "Here is one idea." }], ["done", {}]]) }));
  await page.goto("/");
  await page.getByTestId("composer").fill("food in KL");
  await page.getByTestId("send").click();
  const href = await page.getByRole("link", { name: "Open in Maps" }).first().getAttribute("href");
  expect(href).toContain("https://www.google.com/maps/search/Wong%20Ah%20Wah%20Restaurant%2C%20Kuala%20Lumpur%2C%20Malaysia/@3.14590,101.70880,17z");
  expect(href).not.toContain("("); // the bracketed branch note is dropped: it confuses search
});

test("route days use place names, not raw coordinates (real backend and data)", async ({ page }) => {
  await prepare(page);
  expect((await page.request.post("/api/auth/test-login", { headers: H(), data: { sub: "mp" + Date.now().toString(36), name: "Maps Tester" } })).status()).toBe(200);
  const call = async (m, p, d) => (await page.request.fetch(p, { method: m, headers: H(), data: d }));
  const trip = (await (await call("POST", "/api/trips", { name: "Maps check", region: "KUL" })).json()).trip.id;
  for (const [type, id] of [["restaurant", "res-kul-001"], ["attraction", "att-kul-001"], ["attraction", "att-kul-002"]]) expect((await call("POST", `/api/trips/${trip}/places`, { type, place_id: id })).status()).toBe(201);
  const r = await (await call("POST", `/api/trips/${trip}/route`, { days: 1, include_maybe: true })).json();
  const url = r.days[0].maps_url;
  expect(url).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=/);
  const q = new URLSearchParams(url.split("?")[1]);
  for (const k of ["origin", "destination", "waypoints"]) {
    expect(q.get(k), k).toMatch(/, Malaysia/);
    expect(q.get(k), k).not.toMatch(/^-?\d+\.\d+,\s*-?\d+\.\d+$/); // not a bare coordinate pair
  }
  expect(q.get("origin")).not.toContain("(");
});

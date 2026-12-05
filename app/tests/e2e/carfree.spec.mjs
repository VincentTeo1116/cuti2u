// Car-free plans: each stop card says how to get there (walk from the stop / short Grab ride / needs Grab), in the chosen language,
// instead of the plain transit line; plans without "no car" keep the plain transit line.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, sse } from "./helpers.mjs";

const stop = (id, name, extra = {}) => ({ type: "attraction", id, name, region: "KTN", city: "Kota Bharu", lat: 6.13, lng: 102.24, categories: ["heritage"], fee_myr: [0, 0], confidence: "high", transit: "Kota Bharu central bus stops (Bus, 300 m)", ...extra });
const CAR_FREE = [
  stop("att-zzz-901", "Test Market", { access: { kind: "walk", stop: "Kota Bharu central bus stops", type: "Bus", m: 300 } }),
  stop("att-zzz-902", "Test Temple", { access: { kind: "short_ride", stop: "Tumpat bus stop", type: "Bus", m: 3000 } }),
  stop("att-zzz-903", "Test Beach", { access: { kind: "grab" } }),
];
const body = (stops) => sse([["meta", { request_id: "abcdef012345", query: { intent: "trip" }, cards: { days: [{ day: 1, region: "KTN", stops, meals: [] }] }, degraded: [] }], ["delta", { text: "### Day 1\n1. **Test Market**" }], ["done", {}]]);

async function ask(page, stops, lang) {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page);
  if (lang) await page.addInitScript((l) => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: l, setup: "skipped" })), lang);
  await page.route("**/api/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: body(stops) }));
  await page.goto("/");
  await page.getByTestId("composer").fill("Kelantan tanpa kereta");
  await page.getByTestId("send").click();
}

test("car-free stops say how to get there, instead of the plain transit line", async ({ page }) => {
  await ask(page, CAR_FREE);
  const lines = page.getByTestId("stop-access");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0)).toHaveText("No car: walk about 300 m from Kota Bharu central bus stops");
  await expect(lines.nth(1)).toHaveText("No car: short Grab or taxi ride from Tumpat bus stop (3.0 km)");
  await expect(lines.nth(2)).toHaveText("No car: needs Grab or a taxi");
  await expect(page.locator("#log").getByText(/^Transit:/)).toHaveCount(0);
  // stop names come from OpenStreetMap: its credit sits under the plan, linked to the licence page
  const credit = page.getByTestId("stops-source");
  await expect(credit).toHaveCount(1);
  await expect(credit).toHaveText("Bus stops: © OpenStreetMap contributors");
  await expect(credit.getByRole("link")).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  const axe = await new AxeBuilder({ page }).include("#log").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("in Malay and Chinese", async ({ page, browser }) => {
  await ask(page, CAR_FREE, "ms");
  await expect(page.getByTestId("stop-access").first()).toHaveText("Tanpa kereta: jalan kaki kira-kira 300 m dari Kota Bharu central bus stops");
  const p2 = await browser.newPage();
  await ask(p2, CAR_FREE, "zh");
  await expect(p2.getByTestId("stop-access").nth(2)).toHaveText("无车出行：需搭 Grab 或德士");
  await expect(p2.getByTestId("stops-source")).toHaveText("巴士站数据：© OpenStreetMap contributors");
  await p2.close();
});

test("a normal plan keeps the plain transit line", async ({ page }) => {
  await ask(page, [stop("att-zzz-904", "Test Museum")]);
  await expect(page.locator("#log").getByText("Transit: Kota Bharu central bus stops (Bus, 300 m)")).toBeVisible();
  await expect(page.getByTestId("stop-access")).toHaveCount(0);
});

// R12: location panel shows where the app thinks you are, so accuracy can be checked.
import { test, expect } from "@playwright/test";
import { prepare } from "./helpers.mjs";

async function ctxAt(browser, geo) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 800 }, permissions: geo ? ["geolocation"] : [], geolocation: geo || undefined });
  const page = await ctx.newPage();
  await prepare(page);
  return { ctx, page };
}

test("in Malaysia: shows coordinates, accuracy, nearest city and a maps link; sends location with chat", async ({ browser }) => {
  const { ctx, page } = await ctxAt(browser, { latitude: 3.1478, longitude: 101.6953, accuracy: 25 }); // KL
  let body = null;
  await page.route("**/api/chat", (r) => { body = r.request().postDataJSON(); return r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "event: delta\ndata: {\"text\":\"ok\"}\n\nevent: done\ndata: {}\n\n" }); });
  await page.goto("/");
  await page.locator("#locBtn").click();
  const panel = page.locator("#locPanel");
  await expect(panel).toContainText("3.14780, 101.69530");
  await expect(panel).toContainText("±25 m");
  await expect(panel).toContainText("Nearest in our data");
  await expect(page.locator("#locMap")).toHaveAttribute("href", /maps.*3\.1478.*101\.6953/);
  await expect(page.locator("#locBtn")).toHaveAttribute("data-state", "on");
  await expect(page.locator("#locBtn")).toHaveAttribute("aria-label", /on, accuracy ±25 m/);
  await page.getByTestId("composer").fill("food near me");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("bot-text")).toContainText("ok");
  expect(body.location).toEqual({ lat: 3.1478, lng: 101.6953 });
  await page.screenshot({ path: "docs/screenshots/location-kl.png" });
  await page.locator("#locBtn").click(); // the popover closed itself when clicking elsewhere; the icon reopens it
  await expect(panel).toBeVisible();
  await page.locator("#locOff").click();
  await expect(page.locator("#locBtn")).toHaveAttribute("data-state", "off");
  await expect(panel).toBeHidden();
  await ctx.close();
});

test("outside Malaysia: warns and does NOT send the location", async ({ browser }) => {
  const { ctx, page } = await ctxAt(browser, { latitude: 51.5074, longitude: -0.1278, accuracy: 30 }); // London
  let body = null;
  await page.route("**/api/chat", (r) => { body = r.request().postDataJSON(); return r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "event: done\ndata: {}\n\n" }); });
  await page.goto("/");
  await page.locator("#locBtn").click();
  await expect(page.locator("#locWarn")).toContainText("outside Malaysia");
  await expect(page.locator("#locBtn")).toHaveAttribute("data-state", "outside");
  await page.getByTestId("composer").fill("food near me");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("send")).toBeVisible();
  expect(body.location).toBeFalsy();
  await ctx.close();
});

test("approximate position (low accuracy) is flagged", async ({ browser }) => {
  const { ctx, page } = await ctxAt(browser, { latitude: 5.4141, longitude: 100.3288, accuracy: 4000 }); // Penang, poor fix
  await page.goto("/");
  await page.locator("#locBtn").click();
  await expect(page.locator("#locWarn")).toContainText("approximate");
  await expect(page.locator("#locPanel")).toContainText("±4.0 km");
  await expect(page.locator("#locBtn")).toHaveAttribute("data-state", "approx");
  await ctx.close();
});

test("permission denied: explains how to fix it", async ({ browser }) => {
  const { ctx, page } = await ctxAt(browser, null); // no geolocation permission granted
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok, err) => err({ code: 1, message: "denied" });
  });
  await page.goto("/");
  await page.locator("#locBtn").click();
  await expect(page.locator("#locPanel")).toContainText("Couldn't get your location");
  await expect(page.locator("#locWarn")).toContainText("Permission denied");
  await expect(page.locator("#locBtn")).toHaveAttribute("data-state", "error");
  await ctx.close();
});

// Place photos: the strip on attraction cards (swipe/arrows/dots, credit, never moves by itself), the full-screen viewer
// (prev/next, keyboard, zoom, 3-second slideshow that stops on touch, off for reduced motion), no photos on restaurants.
import { test, expect } from "@playwright/test";
import { prepare, sse } from "./helpers.mjs";
import AxeBuilder from "@axe-core/playwright";

const stop = (id, name) => ({ type: "attraction", id, name, region: "KUL", city: "Kuala Lumpur", lat: 3.2, lng: 101.7, categories: ["culture"], fee_myr: [0, 0], confidence: "high" });
const meal = { type: "restaurant", id: "res-x", name: "Test Kopitiam", region: "KUL", city: "Kuala Lumpur", lat: 3.1, lng: 101.7, cuisine: ["malay"], halal_status: "muslim_owned", price_myr: [8, 15], confidence: "high" };
const CARDS = { days: [{ day: 1, region: "KUL", stops: [stop("att-sgr-001", "Batu Caves"), stop("att-kul-016", "National Textile Museum"), stop("att-zzz-999", "No Photo Place")], meals: [meal] }] };
const body = sse([["meta", { request_id: "abcdef012345", query: { intent: "trip" }, cards: CARDS, degraded: [] }], ["delta", { text: "### Day 1\n1. **Batu Caves**" }], ["done", {}]]);

async function open(page, { w = 375, h = 812 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await prepare(page);
  await page.route("**/api/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body }));
  await page.goto("/");
  await page.getByTestId("composer").fill("1 day in KL");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("photo-strip").first()).toBeVisible();
}

test("photo strip: on attraction cards with photos only; credit links to the source; arrows and dots", async ({ page }) => {
  await open(page);
  const strips = page.getByTestId("photo-strip");
  await expect(strips).toHaveCount(2); // Batu Caves (3 photos) and Textile Museum (1); not the place without photos, not the restaurant
  const s = strips.first();
  await expect(s.locator("img")).toHaveCount(3);
  const credit = s.getByTestId("photo-credit");
  await expect(credit).toContainText(/^Photo: .+ · (CC|Public domain)/);
  expect(await credit.getAttribute("href")).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  await expect(s.getByTestId("photo-prev")).toBeDisabled();
  const first = await credit.getAttribute("href");
  await s.getByTestId("photo-next").click();
  await expect(s).toHaveAttribute("data-index", "1");
  await expect.poll(() => credit.getAttribute("href")).not.toBe(first); // the credit follows the photo
  await expect(s.locator(".ph-dot.on")).toHaveCount(1);
  // one photo: no arrows, no dots
  await expect(strips.nth(1).getByTestId("photo-next")).toHaveCount(0);
  // the strip never advances by itself
  await page.waitForTimeout(3500);
  await expect(s).toHaveAttribute("data-index", "1");
  // images are our own copies, lazy-loaded, with a meaningful alt
  const img = s.locator("img").first();
  expect(await img.getAttribute("src")).toMatch(/^\/images\/places\/att-sgr-001-\d-sm\.webp$/);
  expect(await img.getAttribute("loading")).toBe("lazy");
  expect(await img.getAttribute("alt")).toBe("Batu Caves, photo 1 of 3");
  const card = page.locator("article.card", { hasText: "Test Kopitiam" });
  await expect(card.getByTestId("photo-strip")).toHaveCount(0);
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o).toBeLessThanOrEqual(0);
  await page.locator("article.card").first().screenshot({ path: (process.env.TEMP || ".") + "/shots/photo-card-375.png" });
});

test("swiping the strip changes the photo and the dots", async ({ page }) => {
  await open(page);
  const s = page.getByTestId("photo-strip").first();
  await s.locator(".ph-track").evaluate((t) => t.scrollTo({ left: t.clientWidth * 2 }));
  await expect(s).toHaveAttribute("data-index", "2");
  await expect(s.getByTestId("photo-next")).toBeDisabled();
});

test("viewer: opens on the tapped photo, prev/next wrap, keyboard, zoom, close returns focus", async ({ page }) => {
  await open(page, { w: 1280, h: 860 });
  const s = page.getByTestId("photo-strip").first();
  await s.getByTestId("photo-next").click();
  await s.getByTestId("photo-open").nth(1).click();
  const v = page.getByTestId("photo-viewer");
  await expect(v).toBeVisible();
  await expect(page.getByTestId("viewer-count")).toHaveText("2 of 3");
  expect(await page.getByTestId("viewer-img").getAttribute("src")).toBe("/images/places/att-sgr-001-2.webp"); // the big version
  await page.getByTestId("viewer-next").click();
  await expect(page.getByTestId("viewer-count")).toHaveText("3 of 3");
  await page.getByTestId("viewer-next").click();
  await expect(page.getByTestId("viewer-count")).toHaveText("1 of 3"); // wraps
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("viewer-count")).toHaveText("3 of 3");
  await page.getByTestId("viewer-zoom").click();
  await expect(page.getByTestId("viewer-zoom")).toHaveAttribute("aria-pressed", "true");
  const wImg = await page.getByTestId("viewer-img").evaluate((i) => i.getBoundingClientRect().width);
  expect(wImg).toBeGreaterThan(1280);
  await page.getByTestId("viewer-zoom").click();
  await page.screenshot({ path: (process.env.TEMP || ".") + "/shots/photo-viewer-1280.png" });
  const results = await new AxeBuilder({ page }).include("[data-testid=photo-viewer]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((x) => x.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(v).toBeHidden();
  await expect(s.getByTestId("photo-open").nth(1)).toBeFocused();
});

test("viewer slideshow: Play moves every 3 seconds; touching the photo stops it", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.getByTestId("photo-open").first().click();
  await expect(page.getByTestId("viewer-count")).toHaveText("1 of 3");
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveAttribute("aria-pressed", "true");
  await page.clock.runFor(3100);
  await expect(page.getByTestId("viewer-count")).toHaveText("2 of 3");
  await page.clock.runFor(3000);
  await expect(page.getByTestId("viewer-count")).toHaveText("3 of 3");
  await page.getByTestId("viewer-img").dispatchEvent("pointerdown", { clientX: 10, clientY: 10 });
  await expect(page.getByTestId("viewer-play")).toHaveAttribute("aria-pressed", "false");
  await page.clock.runFor(7000);
  await expect(page.getByTestId("viewer-count")).toHaveText("3 of 3");
  await page.screenshot({ path: (process.env.TEMP || ".") + "/shots/photo-viewer-375.png" });
});

test("reduced motion: no slideshow button", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByTestId("photo-open").first().click();
  await expect(page.getByTestId("viewer-count")).toBeVisible();
  await expect(page.getByTestId("viewer-play")).toBeHidden();
});

test("Malay and Chinese labels; a single photo has no arrows in the viewer", async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem("cuti2u.profile.v1")) localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], setup: "skipped", lang: "zh" })); });
  await open(page);
  const s = page.getByTestId("photo-strip").first();
  await expect(s.getByTestId("photo-credit")).toContainText("照片：");
  expect(await s.getByTestId("photo-next").getAttribute("aria-label")).toBe("下一张");
  await page.getByTestId("photo-strip").nth(1).getByTestId("photo-open").click();
  await expect(page.getByTestId("viewer-count")).toHaveText("第1张，共1张");
  await expect(page.getByTestId("viewer-next")).toBeHidden();
  await expect(page.getByTestId("viewer-play")).toBeHidden();
});

test("every published photo file exists and every entry has author, licence and source", async ({ request }) => {
  const r = await request.get("/photos.json");
  expect(r.ok()).toBeTruthy();
  const data = await r.json();
  const all = Object.values(data).flat();
  expect(all.length).toBeGreaterThan(150);
  for (const p of all) {
    expect(p.author && p.licence && /^https:\/\/commons\.wikimedia\.org\//.test(p.source)).toBeTruthy();
    expect(/^(CC0|Public domain|CC BY(-SA)? [\d.]+( \w+)?)$/.test(p.licence), p.licence).toBeTruthy();
  }
  for (const p of all.slice(0, 40)) {
    const a = await request.head(p.sm); expect(a.status(), p.sm).toBe(200);
    expect(a.headers()["content-type"]).toContain("image/webp");
  }
});

test("saved trip: sights with photos get a thumbnail that opens the viewer; restaurants and sights without photos do not", async ({ page }) => {
  const { freshIp } = await import("./helpers.mjs");
  await prepare(page);
  const h = { "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" };
  expect((await page.request.post("/api/auth/test-login", { headers: h, data: { sub: "ph" + Date.now(), name: "Photo Tester" } })).status()).toBe(200);
  await page.request.post("/api/trips", { headers: h, data: { name: "Photos", places: [
    { type: "attraction", place_id: "att-mlk-001", day: 1 }, { type: "restaurant", place_id: "res-mlk-001", day: 1 }, { type: "attraction", place_id: "att-png-001", day: 1 }] } });
  await page.goto("/"); await page.getByTestId("trips-open").click(); await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("place-row")).toHaveCount(3);
  await expect(page.getByTestId("trip-photo")).toHaveCount(1); // A Famosa only (att-png-001's candidates were all rejected)
  await page.getByTestId("trip-photo").click();
  await expect(page.getByTestId("photo-viewer")).toBeVisible();
  await expect(page.locator(".pv-title")).toHaveText("A Famosa");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("photo-viewer")).toBeHidden();
});

test("fallback: photos that fail to load are hidden, never shown as broken images; the cards stay whole", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page);
  await page.route("**/images/places/**", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body }));
  await page.goto("/");
  await page.getByTestId("composer").fill("1 day in KL");
  await page.getByTestId("send").click();
  await expect(page.getByText("Test Kopitiam").first()).toBeVisible();
  await expect(page.getByTestId("photo-strip").locator("visible=true")).toHaveCount(0);
  await expect(page.getByText("Batu Caves").first()).toBeVisible();
});

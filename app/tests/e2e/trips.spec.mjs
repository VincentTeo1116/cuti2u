// Account + trips UI against the real backend (APP_ENV=test gives a test-only login). Chat answers are mocked so cards use real place ids.
import { test, expect } from "@playwright/test";
import { prepare, sse, freshIp, openProfile, openTrips } from "./helpers.mjs";

const KL1 = { type: "restaurant", id: "res-kul-001", name: "Wong Ah Wah Restaurant (Jalan Alor)", region: "KUL", city: "Kuala Lumpur", lat: 3.1459, lng: 101.7088, cuisine: ["chinese"], halal_status: "non_halal", price_myr: [20, 40], menu: [], allergens_present: [], confidence: "high" };
const KL2 = { type: "attraction", id: "att-kul-002", name: "Petronas Twin Towers", region: "KUL", city: "Kuala Lumpur", lat: 3.1579, lng: 101.7116, categories: ["landmark"], fee_myr: [98, 98], confidence: "high" };

async function mockCards(page, captured) {
  await page.route("**/api/chat", async (route) => {
    if (captured) captured.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [KL1, KL2] }, degraded: [] }], ["delta", { text: "Here are two ideas in KL." }], ["done", {}]]) });
  });
}
async function login(page, sub, picture) {
  const r = await page.request.post("/api/auth/test-login", { headers: { "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" }, data: { sub, name: "Tester " + sub, picture } });
  expect(r.status()).toBe(200);
}
const uniq = () => "e2e" + Date.now().toString(36) + Math.floor(Math.random() * 1000);
async function ask(page, text = "things to do in KL") {
  await page.getByTestId("composer").fill(text);
  await page.getByTestId("send").click();
  await expect(page.getByTestId("bot-text").last()).toContainText("two ideas");
}

test("guest: sign-in button, no trips button, Save offers sign-in", async ({ page }) => {
  await prepare(page); await mockCards(page);
  await page.goto("/");
  await expect(page.getByTestId("sign-in")).toBeVisible();
  await expect(page.locator("#acct > a:visible")).toHaveCount(1);
  await expect(page.getByTestId("sign-in").locator("svg")).toBeVisible();
  await expect(page.locator("#profBtn")).toBeHidden();
  await expect(page.getByTestId("trips-open")).toBeHidden();
  await expect(page.locator("#themeToggle")).toBeHidden();
  await expect(page.locator("#waiterBtn")).toHaveCount(0);
  await expect(page.locator("#lwBtn")).toBeVisible();
  await expect(page.getByTestId("trip-chip")).toBeHidden();
  await page.getByTestId("settings-open").click(); // guests reach Personalization through Settings
  await expect(page.locator("#prof")).toBeVisible();
  await page.getByTestId("pers-open").click();
  await expect(page.locator("#prof")).toBeHidden();
  await expect(page.locator("#pers")).toBeVisible();
  await expect(page.getByLabel("Halal only")).toBeVisible();
  await page.getByTestId("pers-back").click(); // opened from Settings: back returns there
  await expect(page.locator("#prof")).toBeVisible();
  await page.locator("#profClose").click();
  await ask(page);
  await page.getByTestId("save-place").first().click();
  await expect(page.getByTestId("add-menu")).toContainText("Sign in");
  await expect(page.getByTestId("add-menu").getByRole("link", { name: "Sign in with Google" })).toHaveAttribute("href", /\/api\/auth\/google\/start/);
});

test("profile consolidates account actions and shows the validated Google avatar", async ({ page }) => {
  const picture = "https://lh3.googleusercontent.com/a/test-avatar=s96-c";
  await prepare(page);
  await page.goto("/");
  await expect(page.getByTestId("sign-in")).toBeVisible();
  await login(page, uniq(), "https://avatars.evil.example/avatar.png");
  expect((await (await page.request.get("/api/me")).json()).user.picture).toBeNull();
  await login(page, uniq(), picture);
  await page.reload();
  await expect(page.locator("#profBtn img")).toHaveAttribute("src", picture);
  expect((await (await page.request.get("/api/me")).json()).user.picture).toBe(picture);

  await openProfile(page);
  await expect(page.locator("#prof")).toBeVisible();
  await expect(page.locator("#profileAvatar")).toHaveAttribute("src", picture);
  await expect(page.getByTestId("trips-open")).toBeVisible();
  await expect(page.getByTestId("sign-out")).toBeVisible();
  await expect(page.locator("#themeToggle")).toBeVisible();
  await page.locator("#profClose").click();
  await page.getByTestId("account-open").click(); // signed in: the sidebar account button opens Personalization (allergy card)
  await expect(page.getByTestId("p-waiter")).toBeVisible();
  await page.locator("#persClose").click();

  await page.setViewportSize({ width: 390, height: 844 });
  await openProfile(page); // (closed above, before Personalization)
  const box = await page.locator("#prof").boundingBox();
  expect(box.width).toBe(390);
  expect(box.height).toBe(844);
});

test("signed in: save into a trip with a smart default, trip chip, budget, route, share, delete", async ({ page, browser }) => {
  const sent = [];
  await prepare(page); await mockCards(page, sent);
  const sub = uniq(); await login(page, sub);
  await page.goto("/");
  await expect(page.getByTestId("acct-name")).toContainText("Tester");
  await expect(page.getByTestId("trips-open")).toBeVisible(); // My trips sits in the sidebar once signed in
  await ask(page);

  // first save: no trips yet, so it proposes a new trip named after the region
  await page.getByTestId("save-place").first().click();
  await expect(page.getByTestId("new-trip-name")).toHaveValue("Kuala Lumpur trip");
  await page.getByTestId("create-trip-add").click();
  await expect(page.locator("#toast")).toContainText("Added to Kuala Lumpur trip");
  await expect(page.getByTestId("save-place").first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("trip-chip")).toContainText("Kuala Lumpur trip"); // first trip becomes active

  // second save: the KL trip is the suggested default
  await page.getByTestId("save-place").nth(1).click();
  await expect(page.getByTestId("add-to-trip").first()).toContainText("suggested");
  await page.getByTestId("add-to-trip").first().click();
  await expect(page.getByTestId("save-place").nth(1)).toHaveAttribute("aria-pressed", "true");

  // a new question while a trip is active carries the trip id
  await ask(page, "more ideas");
  expect(sent.at(-1).trip_id).toMatch(/^[a-f0-9]{12}$/);

  // the trip view
  await openTrips(page);
  await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("place-row")).toHaveCount(2);
  await expect(page.getByTestId("budget")).toContainText("RM");
  await page.getByTestId("visited").first().check();
  await expect(page.getByTestId("visited").first()).toBeChecked(); // survives the reload that follows the change
  await page.waitForLoadState("networkidle");
  await page.getByTestId("route-days").selectOption("2");
  await page.getByTestId("plan-route").click();
  await expect(page.getByTestId("route-day").first()).toContainText("Day 1");
  await expect(page.getByTestId("route-day").first().getByRole("link", { name: /Google Maps/ })).toHaveAttribute("href", /google\.com\/maps/);

  // share link opens for someone who is not signed in, without personal data
  await page.getByTestId("share-trip").click();
  const url = await page.getByTestId("trip-share-url").inputValue();
  expect(url).toMatch(/\/t\/[A-Za-z0-9]{10}$/);
  const guest = await browser.newContext(); const gp = await guest.newPage();
  await gp.goto(url);
  await expect(gp.locator("#title")).toHaveText("Kuala Lumpur trip");
  await expect(gp.locator("#places")).toContainText("Petronas Twin Towers");
  await expect(gp.locator("body")).not.toContainText("Tester");
  await guest.close();

  // delete the trip (confirm dialog)
  await page.getByTestId("delete-trip").click();
  await page.locator("#confOk").click();
  await expect(page.getByTestId("trip-row")).toHaveCount(0);
  await page.getByTestId("trips-close").click();
  await expect(page.getByTestId("trip-chip")).toContainText("No trip");
});

test("safety badges in a trip match the profile", async ({ page }) => {
  await prepare(page); await mockCards(page);
  await login(page, uniq());
  await page.request.put("/api/me/profile", { headers: { "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" }, data: { halal: true, setup: "skipped" } });
  await page.goto("/");
  await ask(page);
  await page.getByTestId("save-place").first().click();
  await page.getByTestId("create-trip-add").click();
  await expect(page.locator("#toast")).toContainText("Added");
  await openTrips(page);
  await page.getByTestId("trip-row").first().click();
  await expect(page.getByTestId("safety-badge").first()).toContainText(/halal/i); // a non-halal place for a halal user is labelled in words
});

test("chats sync: a chat written here comes back after the browser forgets it", async ({ page }) => {
  await prepare(page); await mockCards(page);
  await login(page, uniq());
  await page.goto("/");
  await ask(page, "sync me please");
  await expect.poll(async () => (await (await page.request.get("/api/chats", { headers: { "x-test-ip": freshIp() } })).json()).chats.length).toBe(1);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId("chat-item").filter({ hasText: "sync me please" })).toHaveCount(1);
});

test("sign out and delete account from the UI", async ({ page }) => {
  await prepare(page);
  const sub = uniq(); await login(page, sub);
  await page.goto("/");
  await openProfile(page);
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("sign-in")).toBeVisible();
  await login(page, sub);
  await page.reload();
  await openProfile(page);
  await page.getByTestId("delete-account").click();
  await page.locator("#confOk").click();
  await expect(page.getByTestId("sign-in")).toBeVisible({ timeout: 10000 });
  expect((await page.request.get("/api/me")).status()).toBe(200);
  expect((await (await page.request.get("/api/me")).json()).signed_in).toBe(false);
});

test("auth_error in the address bar shows a message and is cleaned from the URL", async ({ page }) => {
  await prepare(page);
  await page.goto("/?auth_error=denied");
  await expect(page.locator("#toast")).toContainText("cancelled");
  await expect(page).toHaveURL(/\/$/);
});

test("trip page: unknown link is a clear message, malformed link is the 404 page", async ({ page }) => {
  await page.goto("/t/zzzzzzzzzz");
  await expect(page.locator("#err")).toContainText("does not exist or has expired");
  const r = await page.request.get("/t/bad");
  expect(r.status()).toBe(404);
});

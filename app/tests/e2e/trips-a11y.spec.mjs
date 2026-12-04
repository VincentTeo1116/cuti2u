// Account/trips screens: gate, 401 message, then axe + overflow + touch targets with the trips dialog and menus open, 320 to 1440 px, light and dark.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, sse, freshIp, openTrips } from "./helpers.mjs";

const KL1 = { type: "restaurant", id: "res-kul-001", name: "Wong Ah Wah Restaurant (Jalan Alor)", region: "KUL", city: "Kuala Lumpur", lat: 3.1459, lng: 101.7088, cuisine: ["chinese"], halal_status: "non_halal", price_myr: [20, 40], menu: [], allergens_present: [], confidence: "high" };
const KL2 = { type: "attraction", id: "att-kul-002", name: "Petronas Twin Towers", region: "KUL", city: "Kuala Lumpur", lat: 3.1579, lng: 101.7116, categories: ["landmark"], fee_myr: [98, 98], confidence: "high" };

test("login required: the page shows a sign-in gate and the composer is disabled", async ({ page }) => {
  await prepare(page);
  await page.route("**/api/me", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ signed_in: false, login_required: true }) }));
  await page.goto("/");
  await expect(page.getByTestId("gate-signin")).toBeVisible();
  await expect(page.getByTestId("composer")).toBeDisabled();
  await expect(page.getByTestId("send")).toBeDisabled();
});

test("a 401 from chat shows a Sign in button instead of Try again", async ({ page }) => {
  await prepare(page);
  await page.route("**/api/chat", (r) => r.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Please sign in to use cuti2u.", code: "auth_required", request_id: "abcdef012345" }) }));
  await page.goto("/");
  await page.getByTestId("composer").fill("hello"); await page.getByTestId("send").click();
  await expect(page.getByTestId("signin-error")).toBeVisible();
  await expect(page.getByTestId("retry")).toHaveCount(0);
});

for (const scheme of ["light", "dark"]) {
  for (const [w, h] of [[320, 640], [768, 1024], [1440, 900]]) {
    test(`trips screens ${w}px ${scheme}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
      const page = await ctx.newPage();
      await prepare(page);
      await page.route("**/api/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [KL1, KL2] }, degraded: [] }], ["delta", { text: "Two ideas." }], ["done", {}]]) }));
      const r = await page.request.post("/api/auth/test-login", { headers: { "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" }, data: { sub: "a11y" + scheme + w + Date.now().toString(36) } });
      expect(r.status()).toBe(200);
      await page.goto("/");
      await page.getByTestId("composer").fill("kl"); await page.getByTestId("send").click();
      await expect(page.getByTestId("bot-text")).toContainText("Two ideas");

      const check = async (label, exclude = null) => {
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(over, label + ": page overflows horizontally").toBeLessThanOrEqual(0);
        const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]);
        if (exclude) axe.exclude(exclude);
        const res = await axe.analyze();
        expect(res.violations.map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(" | ")), label + ": axe").toEqual([]);
      };
      await check("answer with Save buttons");
      await page.getByTestId("save-place").first().click();
      await expect(page.getByTestId("new-trip-name")).toBeVisible();
      await page.screenshot({ path: `docs/screenshots/trips-add-${w}-${scheme}.png` });
      await check("add-to-trip menu");
      await page.getByTestId("create-trip-add").click();
      await expect(page.locator("#toast")).toContainText("Added");

      await page.getByTestId("trip-chip").click();
      await expect(page.locator("#tripMenu")).toBeVisible();
      await page.screenshot({ path: `docs/screenshots/trips-chip-${w}-${scheme}.png` });
      await check("trip chip menu", "#log [data-testid=copy], #log [data-testid=share], #log [data-testid=save-trip]"); // the open menu sits over the message's Copy button (taller cards since the mascot pictures)
      await page.keyboard.press("Escape");

      if (w < 900) await page.getByRole("button", { name: "Open chat list" }).click();
      await openTrips(page);
      await page.getByTestId("trip-row").first().click();
      await expect(page.getByTestId("place-row")).toHaveCount(1);
      await page.getByTestId("plan-route").click();
      await expect(page.getByTestId("route-day").first()).toBeVisible();
      await page.screenshot({ path: `docs/screenshots/trips-dialog-${w}-${scheme}.png` });
      await check("trips dialog");

      const small = await page.evaluate(() => [...document.querySelectorAll("#tripsDlg button, #tripsDlg select, #tripsDlg input[type=text], #tripsDlg a")].filter((e) => {
        const b = e.getBoundingClientRect(); return b.width && b.height && (b.height < 43.5 || b.width < 43.5);
      }).map((e) => (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 30) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
      expect(small, "dialog targets under 44px").toEqual([]);
      await ctx.close();
    });
  }
}

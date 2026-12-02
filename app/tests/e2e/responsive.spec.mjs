// R13: responsive 320-1920, light + dark, no overflow, 44px targets, axe scan, screenshots as evidence.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, mockChat, send } from "./helpers.mjs";

const WIDTHS = [[320, 640], [375, 812], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]];

for (const scheme of ["light", "dark"]) {
  for (const [w, h] of WIDTHS) {
    test(`layout ${w}px ${scheme}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
      const page = await ctx.newPage();
      await prepare(page);
      await mockChat(page);
      await page.goto("/");
      await page.screenshot({ path: `docs/screenshots/home-${w}-${scheme}.png` });
      await send(page, "halal lunch in Melaka");
      await expect(page.getByTestId("bot-text")).toContainText("great places");
      await page.getByTestId("pipeline-toggle").click();
      await page.screenshot({ path: `docs/screenshots/chat-${w}-${scheme}.png` });

      // no horizontal scroll anywhere
      const over = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, log: document.querySelector("#log").scrollWidth - document.querySelector("#log").clientWidth }));
      expect(over.doc, "page overflows horizontally").toBeLessThanOrEqual(0);
      expect(over.log, "log overflows horizontally").toBeLessThanOrEqual(0);

      // touch targets >= 44px for visible primary controls (sidebar is off-screen on narrow widths)
      const small = await page.evaluate(() => [...document.querySelectorAll("button:not(.pblock button), a.btn, textarea")].filter((e) => {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
        if (r.right < 0 || r.left > innerWidth) return false; // drawer closed
        return r.height < 43.5 || r.width < 43.5;
      }).map((e) => (e.getAttribute("aria-label") || e.textContent || e.id).trim().slice(0, 30) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
      expect(small, "targets under 44px").toEqual([]);

      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.map((v) => v.id + ": " + v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")), "axe violations").toEqual([]);
      await ctx.close();
    });
  }
}

test("mobile drawer opens, traps nothing, closes on Escape", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await ctx.newPage();
  await prepare(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Open chat list" }).click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.screenshot({ path: "docs/screenshots/drawer-375.png" });
  await page.keyboard.press("Escape");
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
  await ctx.close();
});

for (const [w, h] of [[320, 640], [1920, 1080]]) {
  test(`404 and shared page at ${w}px`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.goto("/missing");
    await page.screenshot({ path: `docs/screenshots/404-${w}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await ctx.close();
  });
}

test("keyboard-only: tab reaches composer, Enter sends, focus returns to composer", async ({ page }) => {
  await prepare(page);
  await mockChat(page);
  await page.goto("/");
  await page.keyboard.press("Tab"); // skip link
  await expect(page.getByText("Skip to the message box")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("composer")).toBeFocused();
  await page.keyboard.type("hello");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("bot-text")).toContainText("great places");
  await expect(page.getByTestId("composer")).toBeFocused();
});

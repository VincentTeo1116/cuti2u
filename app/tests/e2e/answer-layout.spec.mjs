// Trip answers: numbered stops with nested details render as real nested lists, numbering survives blank lines, Copy keeps the shape,
// and a halal code the model should not have printed is shown as words.
import { test, expect } from "@playwright/test";
import { prepare, mockChat, send } from "./helpers.mjs";

const PLAN = [
  "Here is your plan:",
  "",
  "### Day 1: Heritage Walk",
  "Old KL on foot",
  "**Stops**",
  "1. **Sri Mahamariamman Temple**: oldest Hindu temple in KL",
  "   - Free · Pasar Seni LRT, 450 m",
  "   - Remove shoes; dress modestly",
  "",
  "2. **Petaling Street**: souvenirs and street food",
  "   - Free · Pasar Seni LRT, 350 m",
  "",
  "3. **Merdeka Square**: where the flag was first raised",
  "**Meals**",
  "- **Lunch: Nasi Kandar Pelita**: curries near KLCC",
  "  - muslim_owned",
  "  - RM10–30 · KLCC LRT, 700 m",
  "",
  "### Day 2: Museums",
  "**Stops**",
  "1. **National Museum**: Malaysia's story",
  "   - RM5 · Muzium Negara MRT, 100 m",
].join("\n");

test.beforeEach(async ({ context }) => { await context.grantPermissions(["clipboard-read", "clipboard-write"]); });

for (const [w, h] of [[375, 812], [1280, 900]]) {
  test(`${w}px: stops are numbered with their details nested; meals are labelled items`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await prepare(page); await mockChat(page, PLAN); await page.goto("/");
    await send(page, "2 days in KL");
    const b = page.getByTestId("bot-text").last();
    await expect(b).toContainText("National Museum");
    const day1 = b.locator("ol").first();
    await expect(day1.locator(":scope > li")).toHaveCount(3); // blank lines between stops do not split the list
    await expect(day1.locator(":scope > li").nth(0).locator("ul > li")).toHaveText(["Free · Pasar Seni LRT, 450 m", "Remove shoes; dress modestly"]);
    await expect(b.locator("ol")).toHaveCount(2); // day 2 starts again at 1
    expect(await b.locator("ol").nth(1).getAttribute("start")).toBeNull();
    // the stop numbers the reader sees
    const nums = await day1.evaluate((ol) => [...ol.children].map((li, i) => (ol.start || 1) + i));
    expect(nums).toEqual([1, 2, 3]);
    const lunch = b.locator("ul > li", { hasText: "Lunch: Nasi Kandar Pelita" });
    await expect(lunch.locator("ul > li").first()).toHaveText("Muslim-owned"); // the code is shown as words
    await expect(b).not.toContainText("muslim_owned");
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(o).toBeLessThanOrEqual(0);
    if (w === 375) await b.screenshot({ path: (process.env.TEMP || ".") + "/shots/layout-375.png" });
  });
}

test("Copy keeps numbers and indentation, and never the halal code", async ({ page }) => {
  await prepare(page); await mockChat(page, PLAN); await page.goto("/");
  await send(page, "2 days in KL");
  await expect(page.getByTestId("bot-text").last()).toContainText("National Museum");
  await page.getByTestId("copy").last().click();
  const txt = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n"); // the Windows clipboard uses CRLF
  expect(txt).toContain("1. Sri Mahamariamman Temple: oldest Hindu temple in KL\n   - Free · Pasar Seni LRT, 450 m");
  expect(txt).toContain("- Lunch: Nasi Kandar Pelita: curries near KLCC\n  - Muslim-owned");
  expect(txt).not.toContain("muslim_owned");
});

// Trip planner calendar: public-holiday dots and school-holiday bars for the states chosen on the map, the day's names on hover / tap /
// keyboard focus, the holidays inside the chosen dates, and the Malay names. "Today" is fixed at 3 Dec 2026 so December 2026 shows first.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare } from "./helpers.mjs";

async function openPlanner(page, { lang, w = 1280, h = 900 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((l) => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], setup: "skipped", lang: l })), lang || null);
  await prepare(page);
  await page.clock.setFixedTime(new Date("2026-12-03T04:00:00Z"));
  await page.goto("/");
  await page.getByTestId("plan-trip").click();
  await expect(page.getByTestId("planner")).toBeVisible();
}
const day = (page, iso) => page.locator(`[data-testid=cal-day][data-date="${iso}"]`);

test("no state chosen: only holidays kept in every state get a dot; choosing states adds theirs, with names", async ({ page }) => {
  await openPlanner(page);
  await expect(day(page, "2026-12-25")).toHaveClass(/\bhol\b/);
  await expect(day(page, "2026-12-25")).toHaveAttribute("title", /Christmas Day/);
  await expect(day(page, "2026-12-11")).not.toHaveClass(/\bhol\b/); // Sultan of Selangor's birthday: Selangor only
  await page.getByTestId("map-SGR").click();
  await expect(day(page, "2026-12-11")).toHaveClass(/\bhol\b/);
  await expect(day(page, "2026-12-11")).toHaveAttribute("title", /Birthday of the Sultan of Selangor/);
  await expect(day(page, "2026-12-15")).toHaveClass(/\bsch\b/); // year-end school holidays
  await expect(day(page, "2026-12-15")).not.toHaveClass(/\bhol\b/);
  await page.getByTestId("map-KUL").click();
  await expect(day(page, "2026-12-11")).toHaveAttribute("title", /Selangor\)/); // with two states, it says which one
  await expect(day(page, "2026-12-25")).not.toHaveAttribute("title", /\(/); // in both: no list
  // screen readers get the names in the button label
  await expect(day(page, "2026-12-25")).toHaveAttribute("aria-label", /Christmas Day/);
});

test("tap or keyboard focus shows the day's holidays under the calendar; a range lists its holidays", async ({ page }) => {
  await openPlanner(page, { w: 390, h: 844 });
  await page.getByTestId("chip-JHR").click(); await page.getByTestId("chip-PHG").click(); await page.getByTestId("chip-KUL").click();
  // phones: go to the dates step
  await page.getByTestId("pl-next").click();
  await expect(page.getByTestId("pl-step")).toContainText("Step 2 of 3");
  await page.getByTestId("pl-from").selectOption("jb-land");
  await page.getByTestId("pl-next").click();
  await expect(page.getByTestId("calendar")).toBeVisible();
  await day(page, "2026-12-23").click();
  await day(page, "2026-12-26").click();
  await expect(page.getByTestId("cal-note")).toContainText("School holidays");
  await expect(page.getByTestId("cal-hols")).toContainText("Christmas Day");
  await day(page, "2026-12-26").press("ArrowLeft"); // keyboard: focus 25 Dec
  await expect(page.getByTestId("cal-note")).toContainText("Christmas Day");
  await expect(page.getByTestId("cal-legend")).toContainText("Public holiday");
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o).toBeLessThanOrEqual(0);
  await page.getByTestId("calendar").screenshot({ path: (process.env.TEMP || ".") + "/shots/cal-hol-390.png" });
});

test("Malay: holiday names in Malay; the calendar with marks passes axe", async ({ page }) => {
  await openPlanner(page, { lang: "ms" });
  await page.getByTestId("map-SBH").click();
  await expect(day(page, "2026-12-25")).toHaveAttribute("title", /Hari Krismas/);
  await expect(day(page, "2026-12-24")).toHaveClass(/\bhol\b/); // Christmas Eve is a Sabah holiday
  const r = await new AxeBuilder({ page }).include("[data-testid=calendar]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

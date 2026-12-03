// Long weekends: opened from the sidebar, asks for the home state (saved to the profile), lists breaks from the official 2027 list with
// leave ideas and "expected" labels, opens the trip planner on those dates, follows the language, passes axe, fits a phone.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare } from "./helpers.mjs";

const KEY = "cuti2u.profile.v1";
async function open(page, { home, lang, w = 375, h = 812 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(([k, home, lang]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ halal: false, vegetarian: false, allergens: [], setup: "skipped", home, lang })); }, [KEY, home || null, lang || null]);
  await prepare(page);
  await page.clock.setFixedTime(new Date("2027-01-10T04:00:00Z")); // a fixed "today" (12:00 in Malaysia) so the list is stable
  await page.goto("/");
  if (await page.locator("#menuBtn").isVisible()) await page.locator("#menuBtn").click();
  await page.getByTestId("lw-open").click();
  await expect(page.getByTestId("lw")).toBeVisible();
}

test("no home state yet: asks for it; choosing one lists breaks and saves it to the profile", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("lw-empty")).toBeVisible();
  await expect(page.getByTestId("lw-state")).toBeFocused();
  await page.getByTestId("lw-state").selectOption("KUL");
  await expect(page.getByTestId("lw-item").first()).toBeVisible();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).home, KEY)).toBe("KUL");
  // past breaks are not shown (today = 10 Jan 2027)
  const starts = await page.getByTestId("lw-item").evaluateAll((els) => els.map((e) => e.dataset.start));
  expect(starts.every((s) => s >= "2027-01-10")).toBe(true);
  expect(starts).toContain("2027-02-06"); // Chinese New Year + replacement Monday
  const cny = page.locator('[data-testid=lw-item][data-start="2027-02-06"]').first();
  await expect(cny).toContainText("Chinese New Year");
  await expect(cny).toContainText("3 days");
  await expect(page.getByTestId("lw-source").first()).toHaveAttribute("href", /kabinet\.gov\.my\/.+HKA-2026\.pdf$/);
  await expect(page.getByTestId("lw-source").last()).toHaveAttribute("href", /kabinet\.gov\.my\/.+HKA_2027\.pdf$/);
  await expect(page.getByTestId("lw-school-source")).toHaveCount(2);
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o).toBeLessThanOrEqual(0);
  await page.getByTestId("lw").screenshot({ path: (process.env.TEMP || ".") + "/shots/lw-375.png" });
});

test("leave ideas: shown with the days to take off; can be hidden", async ({ page }) => {
  await open(page, { home: "KUL" });
  const raya = page.locator('[data-testid=lw-item][data-start="2027-03-10"][data-end="2027-03-14"]');
  await expect(raya).toContainText("1 day of leave");
  await expect(raya).toContainText("Take leave on: Fri, 12 Mar");
  await expect(raya).toContainText("Expected date");
  const all = await page.getByTestId("lw-item").count();
  await page.getByTestId("lw-leave").uncheck();
  await expect(page.getByTestId("lw-leave-badge")).toHaveCount(0);
  expect(await page.getByTestId("lw-item").count()).toBeLessThan(all);
});

test("Friday-Saturday weekend in Terengganu; the list follows the state", async ({ page }) => {
  await open(page, { home: "TRG" });
  await expect(page.locator(".lw-week")).toContainText("Friday and Saturday");
  await expect(page.locator('[data-testid=lw-item][data-start="2027-05-14"]').first()).toContainText("Hari Raya Haji");
  await page.getByTestId("lw-state").selectOption("JHR");
  await expect(page.locator(".lw-week")).toContainText("Saturday and Sunday");
});

test("Plan a trip for these dates: opens the planner with the start and end filled in", async ({ page }) => {
  await open(page, { home: "KUL" });
  await page.locator('[data-testid=lw-item][data-start="2027-02-06"]').first().getByTestId("lw-plan").click();
  await expect(page.getByTestId("lw")).toBeHidden();
  await expect(page.getByTestId("planner")).toBeVisible();
  await expect(page.getByTestId("planner")).toContainText("6");
  const vals = await page.getByTestId("planner").locator("input").evaluateAll((els) => els.map((e) => e.value).join(" | "));
  expect(vals).toMatch(/6.*Feb.*2027|06\/02\/2027|2027-02-06/);
});

test("Malay: labels and holiday names in Malay; axe passes", async ({ page }) => {
  await open(page, { home: "SGR", lang: "ms", w: 1280, h: 860 });
  await expect(page.getByTestId("lw")).toContainText("Cuti hujung minggu panjang");
  await expect(page.locator('[data-testid=lw-item][data-start="2027-02-06"]').first()).toContainText("Tahun Baharu Cina");
  const r = await new AxeBuilder({ page }).include("[data-testid=lw]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await page.getByTestId("lw-close").click();
  await expect(page.getByTestId("lw")).toBeHidden();
});

test("home screen: the next long weekend where you live, with Plan it and All long weekends", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify({ halal: false, vegetarian: false, allergens: [], setup: "skipped", home: "KUL" })), KEY);
  await prepare(page);
  await page.clock.setFixedTime(new Date("2026-12-03T04:00:00Z"));
  await page.goto("/");
  const box = page.getByTestId("next-lw");
  await expect(box).toContainText("Next long weekend in Kuala Lumpur");
  await expect(box).toContainText("25 Dec");
  await expect(box).toContainText("Christmas Day");
  await page.getByTestId("next-lw-plan").click();
  await expect(page.getByTestId("planner")).toBeVisible();
  await expect(page.locator('[data-testid=cal-day][data-date="2026-12-25"]')).toHaveClass(/\bsel\b/);
  await page.keyboard.press("Escape");
  await page.getByTestId("next-lw-all").click();
  await expect(page.getByTestId("lw")).toBeVisible();
  await expect(page.getByTestId("lw-school").first()).toBeVisible(); // Christmas falls in the year-end school holidays
});

test("home screen: no chip without a home state; choosing one in the dialog adds it", async ({ page }) => {
  await open(page, { w: 1280, h: 860 });
  await page.getByTestId("lw-state").selectOption("PNG");
  await page.getByTestId("lw-close").click();
  await expect(page.getByTestId("next-lw")).toContainText("Penang");
});

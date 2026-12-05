// Settings -> Personalization (gear) -> back arrow returns to Settings; from the sidebar (account button, or the guest Personalization
// button) it is a plain close. Screenshots.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, signedInUi } from "./helpers.mjs";

for (const scheme of ["light", "dark"]) {
  test(`guest (${scheme}): the gear button in Settings opens Personalization, and the back arrow returns to Settings`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await prepare(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.locator("#menuBtn").click();
    await page.getByTestId("settings-open").click();
    const open = page.getByTestId("pers-settings");
    await expect(open.locator("svg")).toBeVisible(); // the gear
    await page.screenshot({ path: `docs/screenshots/settings-375-${scheme}.png` });
    await open.click();
    await expect(page.locator("#pers")).toBeVisible();
    await expect(page.locator("#prof")).toBeHidden();
    const back = page.getByTestId("pers-back");
    await expect(back).toBeVisible();
    await expect(back).toHaveAccessibleName("Back to Settings");
    await expect(page.locator("#persClose")).toBeHidden();
    await page.screenshot({ path: `docs/screenshots/personalization-375-${scheme}.png` });
    const axe = await new AxeBuilder({ page }).include("#pers").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await page.getByLabel("Halal only").check(); // not saved: Back works like Cancel
    await back.click();
    await expect(page.locator("#pers")).toBeHidden();
    await expect(page.locator("#prof")).toBeVisible();
    await expect(open).toBeFocused();
    await open.click();
    await expect(page.getByLabel("Halal only")).not.toBeChecked();
  });
}

test("signed in: the sidebar account button opens Personalization with a close button and no back arrow", async ({ page }) => {
  await prepare(page); await signedInUi(page);
  await page.goto("/");
  await page.getByTestId("account-open").click();
  await expect(page.locator("#pers")).toBeVisible();
  await expect(page.getByTestId("pers-back")).toBeHidden();
  await expect(page.locator("#persClose")).toBeVisible();
  await page.locator("#persClose").click();
  await expect(page.locator("#pers")).toBeHidden();
  await expect(page.locator("#prof")).toBeHidden(); // closing goes nowhere else
});

test("guest: the sidebar Personalization button opens it with a close button and no back arrow", async ({ page }) => {
  await prepare(page);
  await page.goto("/");
  await page.getByTestId("pers-open").click();
  await expect(page.locator("#pers")).toBeVisible();
  await expect(page.getByTestId("pers-back")).toBeHidden();
  await page.locator("#persClose").click();
  await expect(page.locator("#pers")).toBeHidden();
  await expect(page.locator("#prof")).toBeHidden();
});

test("signed in: no guest Personalization buttons in the sidebar or in Settings", async ({ page }) => {
  await prepare(page); await signedInUi(page);
  await page.goto("/");
  await expect(page.getByTestId("pers-open")).toBeHidden();
  await page.getByTestId("settings-open").click();
  await expect(page.getByTestId("pers-settings")).toBeHidden();
});

test("Malay: the back arrow is labelled in Malay", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: "ms", setup: "skipped" })));
  await page.goto("/");
  await page.getByTestId("settings-open").click();
  await page.getByTestId("pers-settings").click();
  await expect(page.getByTestId("pers-back")).toHaveAccessibleName("Kembali ke Tetapan");
});

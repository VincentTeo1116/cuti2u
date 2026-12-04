// The opening splash: logo, then a brand-colour circle grows from the centre (joker design), then it fades; it never takes clicks,
// and is not shown at all for reduced motion.
import { test, expect } from "@playwright/test";
import { prepare, signedInUi, openProfile } from "./helpers.mjs";

test("splash: centre zoom-out circle, then gone; never blocks clicks", async ({ page }) => {
  await prepare(page); await page.goto("/");
  const s = await page.evaluate(() => {
    const el = document.getElementById("splash"), a = getComputedStyle(el, "::after");
    return { name: a.animationName, origin: a.transformOrigin, bg: a.backgroundColor, pri: getComputedStyle(document.documentElement).getPropertyValue("--pri").trim(), pe: getComputedStyle(el).pointerEvents };
  });
  expect(s.name).toBe("splashZoom");
  expect(s.pe).toBe("none");
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById("splash")).visibility), { timeout: 4000 }).toBe("hidden");
  await page.getByTestId("composer").fill("works"); // usable once the splash is gone
});

test("reduced motion: no splash", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await prepare(page); await page.goto("/");
  expect(await page.evaluate(() => getComputedStyle(document.getElementById("splash")).display)).toBe("none");
});

test("refreshing an open first-run preferences dialog replays the splash", async ({ page }) => {
  await prepare(page, { fresh: true });
  await page.goto("/");
  await expect(page.locator("dialog.setup")).toBeVisible();
  await page.reload({ waitUntil: "commit" }); // the splash lasts about 1.4 s: waiting for every image to load would miss it
  await expect(page.locator(".splash-logo")).toBeVisible();
  await expect(page.locator("dialog.setup")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById("splash")).visibility), { timeout: 4000 }).toBe("hidden");
  await expect(page.locator("dialog.setup")).toBeVisible();
  await expect(page.locator(".setup-theme")).toHaveCount(0);
});

test("the theme follows the device until Dark mode is pressed; the choice then persists", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await prepare(page);
  await signedInUi(page);
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" }); // nothing chosen yet: follows the device as it changes
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement);
    return [styles.getPropertyValue("--brand-green").trim().toLowerCase(), styles.getPropertyValue("--brand-amber").trim().toLowerCase()];
  })).toEqual(["#0b4f47", "#f2b63f"]);
  await openProfile(page);
  const toggle = page.locator("#themeToggle");
  await expect(toggle).toContainText("Dark mode"); // the label says what pressing does, like the moon icon
  await expect(toggle).toHaveAttribute("aria-label", "Dark mode");
  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toContainText("Light mode"); // sun icon, "Light mode"
  await expect(toggle).toHaveAttribute("aria-label", "Light mode");
  await expect(toggle).not.toHaveAttribute("aria-pressed", /.*/);
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await openProfile(page);
  await expect(toggle).toContainText("Light mode");
  await page.locator("#themeToggle").click();
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" }); // a saved choice beats the device
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
});

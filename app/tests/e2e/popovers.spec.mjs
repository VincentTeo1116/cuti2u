// Visual evidence for the composer popovers (mode dropdown, location popover) in light and dark.
import { test, expect } from "@playwright/test";
import { prepare } from "./helpers.mjs";

for (const scheme of ["light", "dark"]) {
  test("popovers " + scheme, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 760 }, colorScheme: scheme, permissions: ["geolocation"], geolocation: { latitude: 3.1478, longitude: 101.6953, accuracy: 25 } });
    const page = await ctx.newPage();
    await prepare(page);
    await page.goto("/");
    await page.getByTestId("mode").click();
    await expect(page.locator("#modeMenu")).toBeVisible();
    await page.screenshot({ path: `docs/screenshots/popover-mode-${scheme}.png` });
    await page.keyboard.press("Escape");
    await page.getByTestId("location").click();
    await expect(page.locator("#locPanel")).toContainText("Nearest in our data");
    await page.screenshot({ path: `docs/screenshots/popover-location-${scheme}.png` });
    await ctx.close();
  });
}

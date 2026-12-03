// The opening splash: logo, then a brand-colour circle grows from the centre (joker design), then it fades; it never takes clicks,
// and is not shown at all for reduced motion.
import { test, expect } from "@playwright/test";
import { prepare } from "./helpers.mjs";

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

// First-visit weight (5 Dec 2026 assessment, PF1): the six mascot poses were 2.3 MB of PNGs shown at 136 px or less.
// They are now 272 px WebP files (sharp on 2x screens). This keeps the first visit light and every pose actually loading.
import { test, expect } from "@playwright/test";
import { prepare } from "./helpers.mjs";

test("mascot poses are small WebP files that load, and the first visit stays under 1.3 MB uncompressed (was over 3 MB)", async ({ page }) => {
  await prepare(page);
  const sizes = new Map();
  page.on("response", async (r) => { try { sizes.set(new URL(r.url()).pathname, (await r.body()).length); } catch { /* redirects, aborted */ } });
  await page.goto("/", { waitUntil: "load" });
  await page.getByTestId("composer").waitFor();
  const poses = page.locator("#chatMascot img[data-pose]");
  await expect(poses).toHaveCount(6);
  for (const src of await poses.evaluateAll((ims) => ims.map((i) => i.getAttribute("src")))) {
    expect(src).toMatch(/^\/images\/chatbox[a-z-]*\.webp$/);
    expect(sizes.get(src), src + " size").toBeLessThan(30 * 1024);
  }
  expect(await poses.first().evaluate((i) => i.complete && i.naturalWidth)).toBe(272);
  const total = [...sizes.values()].reduce((a, b) => a + b, 0);
  expect(total, "first visit bytes (uncompressed)").toBeLessThan(1300 * 1024);
});

// The Dark mode button says what pressing it does, like its icon, in every language (4 Dec 2026).
import { test, expect } from "@playwright/test";
import { prepare, signedInUi, openProfile } from "./helpers.mjs";

for (const [lang, darkWord, lightWord] of [["ms", "Mod gelap", "Mod cerah"], ["zh", "深色模式", "浅色模式"]]) {
  test(`${lang}: the theme button reads "${darkWord}" in light mode and "${lightWord}" in dark mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await prepare(page);
    await page.addInitScript((l) => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: l, setup: "skipped" })), lang);
    await signedInUi(page);
    await page.goto("/");
    await openProfile(page);
    const toggle = page.locator("#themeToggle");
    await expect(toggle).toContainText(darkWord);
    await toggle.click();
    await expect(toggle).toContainText(lightWord);
    await expect(toggle).toHaveAttribute("aria-label", lightWord);
  });
}

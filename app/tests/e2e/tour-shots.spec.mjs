// Screenshots of the virtual tour guide for docs/screenshots (light and dark, phone width). The identify call is stubbed with a real card.
import { test, expect } from "@playwright/test";
import { prepare } from "./helpers.mjs";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["camera"] });
const JAMEK = { type: "attraction", id: "att-kul-029", name: "Jamek Mosque (Masjid Jamek)", city: "Kuala Lumpur", region: "KUL", lat: 3.1488, lng: 101.6955, categories: ["heritage", "religious"], description: "The city's oldest mosque, built where the Klang and Gombak rivers meet, in a Mughal-inspired style.", history: "Designed by Arthur Benison Hubback and opened in 1909.", fee_myr: [0, 0], hours: "8:30-12:30, 14:30-16:00", transit: "Masjid Jamek LRT (LRT, 100 m)", etiquette: "Cover arms and legs; robes are lent at the gate.", dist_km: 0.3, confidence: "high" };
const NEAR = [{ ...JAMEK, id: "att-kul-022", name: "National Textile Museum", walk_m: 230, walk_min: 3 }, { ...JAMEK, id: "att-kul-006", name: "Sultan Abdul Samad Building & Merdeka Square", walk_m: 480, walk_min: 6 }, { ...JAMEK, id: "att-kul-016", name: "Central Market (Pasar Seni)", walk_m: 640, walk_min: 8 }];

for (const scheme of ["light", "dark"]) {
  test(`tour guide screenshots (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await prepare(page);
    await page.route("**/api/tour/identify", (r) => r.fulfill({ status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "match", places: [{ ...JAMEK, nearby: NEAR }], guess: null, located: true }) }));
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.getByTestId("tour").click();
    await page.screenshot({ path: `docs/screenshots/tour-start-${scheme}.png` });
    await page.getByTestId("tour-file").setInputFiles("public/images/places/att-kul-029-1.webp");
    await page.getByTestId("tour-photo").click({ position: { x: 170, y: 90 } });
    await page.screenshot({ path: `docs/screenshots/tour-shot-${scheme}.png` });
    await page.getByTestId("tour-identify").click();
    await expect(page.getByTestId("tour-result")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `docs/screenshots/tour-result-${scheme}.png` });
    await page.getByTestId("tour-nearby").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `docs/screenshots/tour-nearby-${scheme}.png` });
  });
}

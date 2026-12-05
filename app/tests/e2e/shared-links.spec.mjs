// Settings > Shared links (P1, 5 Dec 2026 assessment): a guest sees the chat links made in this browser and can delete them;
// a signed-in user also sees chat and trip links from the server. Back arrow returns to Settings. Screenshots, axe.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, signedInUi, mockChat, send, openProfile } from "./helpers.mjs";

async function makeLink(page, text) {
  await send(page, text);
  await page.getByTestId("share").last().click();
  await page.getByTestId("share-link").click();
  await expect(page.getByTestId("share-url")).toBeVisible();
  await expect(page.locator(".linkrow")).toContainText("Settings > Shared links");
  return page.getByTestId("share-url").inputValue();
}

for (const scheme of ["light", "dark"]) {
  test(`guest (${scheme}): a chat link appears under Settings > Shared links and can be deleted`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await prepare(page); await mockChat(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const url = await makeLink(page, "share me please");
    await page.keyboard.press("Escape");
    await openProfile(page);
    await page.getByTestId("my-shares").click();
    const dlg = page.getByTestId("shares-dialog");
    await expect(dlg).toBeVisible();
    await expect(page.locator("#prof")).toBeHidden();
    const item = dlg.getByTestId("share-item");
    await expect(item).toHaveCount(1);
    await expect(item.locator("a")).toHaveAttribute("href", url);
    await expect(item).toContainText("Chat link");
    await expect(dlg).toContainText("Sign in to see links from your other devices");
    await page.screenshot({ path: `docs/screenshots/shared-links-375-${scheme}.png` });
    const axe = await new AxeBuilder({ page }).include("#sharesDlg").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);

    // cancel keeps it
    await item.getByTestId("share-delete").click();
    await page.locator("#confirm").getByRole("button", { name: "Cancel" }).click();
    await expect(item).toHaveCount(1);
    // delete removes it on the server
    await item.getByTestId("share-delete").click();
    await page.locator("#confOk").click();
    await expect(dlg.getByTestId("shares-empty")).toBeVisible();
    const p2 = await context.newPage(); await prepare(p2);
    await p2.goto(new URL(url).pathname);
    await expect(p2.locator("#err")).toContainText("does not exist or has expired");

    // back arrow returns to Settings
    await page.getByTestId("shares-back").click();
    await expect(dlg).toBeHidden();
    await expect(page.locator("#prof")).toBeVisible();
    await expect(page.getByTestId("my-shares")).toBeFocused();
  });
}

test("signed in: the list merges server chat and trip links, and deleting a trip link calls the trip route", async ({ page }) => {
  await prepare(page); await signedInUi(page);
  await page.route("**/api/me/shares", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
    chats: [{ id: "ChatAAAAA1", title: "Ipoh food day", created_at: "2026-12-01 10:00:00", expires_at: "2026-12-31 10:00:00" }],
    trips: [{ id: "TripBBBBB2", title: "Penang weekend", created_at: "2026-12-02 10:00:00", expires_at: "2027-01-01 10:00:00" }],
  }) }));
  const deleted = [];
  await page.route("**/api/trip-share/*", (r) => { deleted.push([r.request().method(), r.request().headers()["x-requested-with"], new URL(r.request().url()).pathname]); return r.fulfill({ status: 200, contentType: "application/json", body: "{\"ok\":true}" }); });
  await page.goto("/");
  await openProfile(page);
  await page.getByTestId("my-shares").click();
  const items = page.getByTestId("share-item");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Ipoh food day");
  await expect(items.nth(0)).toContainText("expires 2026-12-31");
  await expect(items.nth(1)).toContainText("Penang weekend");
  await expect(items.nth(1)).toContainText("Trip link");
  await expect(items.nth(1).locator("a")).toHaveAttribute("href", /\/t\/TripBBBBB2$/);
  await expect(page.getByTestId("shares-dialog")).not.toContainText("Sign in to see links");
  await items.nth(1).getByTestId("share-delete").click();
  await page.locator("#confOk").click();
  await expect(items).toHaveCount(1);
  expect(deleted).toEqual([["DELETE", "cuti2u", "/api/trip-share/TripBBBBB2"]]);
});

test("the Shared links screen is translated (中文)", async ({ page }) => {
  await prepare(page);
  await page.goto("/");
  await page.evaluate(() => import("/i18n.js").then((m) => m.setLang("zh")));
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  await openProfile(page);
  await expect(page.getByTestId("my-shares")).toContainText("已分享的链接");
  await page.getByTestId("my-shares").click();
  await expect(page.getByTestId("shares-empty")).toHaveText("您没有已分享的链接。");
});

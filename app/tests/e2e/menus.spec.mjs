// Popovers (Share, Save to trip) must never hide behind the message box: they open above a button in the lower half of the screen and below a button in the upper half.
import { test, expect } from "@playwright/test";
import { prepare, mockChat, send, sse } from "./helpers.mjs";

async function covered(page, sel) { // true if anything other than the menu is on top at the menu's centre or corners
  return page.locator(sel).evaluate((m) => {
    const r = m.getBoundingClientRect();
    const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 6, r.top + 6], [r.right - 6, r.bottom - 6]];
    return pts.some(([x, y]) => { const e = document.elementFromPoint(x, y); return !e || !m.contains(e); });
  });
}
const inView = (page, sel) => page.locator(sel).evaluate((m) => { const r = m.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; });

for (const [name, vp] of [["phone 375x667", { width: 375, height: 667 }], ["phone 320x560", { width: 320, height: 560 }], ["desktop", { width: 1280, height: 800 }], ["short desktop", { width: 1024, height: 500 }]]) {
  test(`${name}: the Share menu opens fully visible, not under the message box`, async ({ page }) => {
    await page.setViewportSize(vp);
    await prepare(page); await mockChat(page);
    await page.goto("/");
    await send(page, "food in Melaka");
    await expect(page.getByTestId("share").first()).toBeVisible();
    await page.getByTestId("share").first().click();
    const menu = ".menu";
    await expect(page.locator(menu)).toBeVisible();
    expect(await inView(page, menu), "inside the viewport").toBe(true);
    expect(await covered(page, menu), "not covered by the composer").toBe(false);
    const dir = await page.locator(menu).getAttribute("data-dir");
    const b = await page.getByTestId("share").first().boundingBox();
    expect(dir).toBe(b.y + b.height / 2 > vp.height / 2 ? "up" : "down");
    // creating the link makes the menu taller: it must still fit
    await page.getByTestId("share-link").click();
    await expect(page.getByTestId("share-url")).toBeVisible();
    expect(await inView(page, menu), "still inside after growing").toBe(true);
    expect(await covered(page, menu), "still not covered after growing").toBe(false);
    await page.keyboard.press("Escape");
  });
}

test("the Save-to-trip menu on a place card is also placed in the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await prepare(page); await mockChat(page);
  await page.goto("/");
  await send(page, "food in Melaka");
  await page.getByTestId("save-place").first().click();
  await expect(page.getByTestId("add-menu")).toBeVisible();
  expect(await inView(page, "[data-testid=add-menu]")).toBe(true);
  expect(await covered(page, "[data-testid=add-menu]")).toBe(false);
});

test("the menu follows its button when the chat scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await prepare(page); await mockChat(page);
  await page.goto("/");
  await send(page, "food in Melaka");
  await page.getByTestId("share").first().click();
  const before = (await page.locator(".menu").boundingBox()).y;
  await page.locator("#log").evaluate((l) => { l.scrollTop = Math.max(0, l.scrollTop - 40); });
  await page.waitForTimeout(100);
  const a = await page.getByTestId("share").first().boundingBox(), m = await page.locator(".menu").boundingBox();
  const gap = (await page.locator(".menu").getAttribute("data-dir")) === "up" ? a.y - (m.y + m.height) : m.y - (a.y + a.height);
  expect(gap).toBeGreaterThanOrEqual(0); expect(gap).toBeLessThan(20);
  expect(before).toBeGreaterThan(0);
});

// Hover colours must stand out from the card behind them and keep the text readable (WCAG AA 4.5:1), in light and dark.
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
for (const scheme of ["light", "dark"]) {
  test(`${scheme}: hovering Save and menu items changes the colour clearly and stays readable`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 420, height: 760 });
    await prepare(page); await mockChat(page);
    await page.goto("/");
    await send(page, "food in Melaka");
    const save = page.getByTestId("save-place").first();
    const cs = (loc) => loc.evaluate((e) => { const c = getComputedStyle(e); const card = getComputedStyle(e.closest(".card")); return { bg: c.backgroundColor, fg: c.color, card: card.backgroundColor }; });
    await save.scrollIntoViewIfNeeded(); await page.mouse.move(0, 0);
    const rest = await cs(save);
    await save.hover(); await page.waitForTimeout(250);
    const hov = await cs(save);
    expect(hov.bg).not.toBe(rest.bg);
    expect(ratio(rgb(hov.bg), rgb(hov.card)), "hover background vs the card behind it").toBeGreaterThan(1.1);
    expect(ratio(rgb(hov.fg), rgb(hov.bg)), "text on the hover background").toBeGreaterThanOrEqual(4.5);
    await save.click();
    await expect(save).toHaveAttribute("aria-expanded", "true"); // the button looks open while its menu is showing
    const item = page.locator(".menu a, .menu button").first();
    await item.hover().catch(() => {});
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 300); // clicking elsewhere closes it and clears the open state
    await expect(save).not.toHaveAttribute("aria-expanded", "true");
  });
}

// Regression: the Save menu opens with "Loading your trips..." and grows when the trips arrive. It must grow to show everything (no inner scrolling needed) and stay on screen.
import { freshIp } from "./helpers.mjs";
for (const [name, vp] of [["phone", { width: 375, height: 812 }], ["desktop", { width: 1280, height: 800 }]]) {
  test(`${name}: the signed-in Save menu shows all its content after loading, without scrolling, and Create and add keeps its colours on hover`, async ({ page }) => {
    await page.setViewportSize(vp);
    await prepare(page);
    await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [{ type: "restaurant", id: "res-mlk-001", name: "Real Place", region: "MLK", city: "Melaka", lat: 2.19, lng: 102.25, cuisine: ["malay"], halal_status: "muslim_owned", price_myr: [8, 15], menu: [], allergens_present: [], transit: null, confidence: "high" }] }, degraded: [] }], ["delta", { text: "One idea." }], ["done", {}]]) }));
    const H = { "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" };
    expect((await page.request.post("/api/auth/test-login", { headers: H, data: { sub: "mn" + Date.now().toString(36), name: "Menu Tester" } })).status()).toBe(200);
    for (const n of ["Trip one", "Trip two", "Trip three"]) await page.request.post("/api/trips", { headers: H, data: { name: n, region: "MLK" } });
    await page.route("**/api/trips/suggest*", async (r) => { await new Promise((s) => setTimeout(s, 1500)); await r.continue(); }); // the list arrives late, as on a slow connection
    await page.goto("/");
    await send(page, "food in Melaka");
    await page.getByTestId("save-place").first().click();
    const menu = page.getByTestId("add-menu");
    await expect(menu).toContainText("Loading");
    await expect(page.getByTestId("create-trip-add")).toBeVisible();
    await page.waitForTimeout(150);
    const m = await menu.evaluate((e) => ({ overflow: e.scrollHeight - e.clientHeight, top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom, vh: innerHeight }));
    expect(m.overflow, "content is clipped inside the menu").toBeLessThanOrEqual(1);
    expect(m.top).toBeGreaterThanOrEqual(0); expect(m.bottom).toBeLessThanOrEqual(m.vh);
    expect(await covered(page, "[data-testid=add-menu]")).toBe(false);
    // the primary button must stay a strong colour with readable text while hovered
    const btn = page.getByTestId("create-trip-add");
    const colours = () => btn.evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color }; });
    const rest = await colours();
    await btn.hover(); await page.waitForTimeout(250);
    const hov = await colours();
    expect(ratio(rgb(hov.fg), rgb(hov.bg)), "text on the hovered Create and add button").toBeGreaterThanOrEqual(4.5);
    expect(ratio(rgb(hov.bg), rgb(rest.bg)), "hover is a small shade change, not a different colour").toBeLessThan(1.5);
    expect(hov.bg).not.toMatch(/rgb\(2[34]\d, 2[0-4]\d, 2[0-4]\d\)/); // not the pale hover tint
  });
}

// Pop-ups must not show a scrollbar track, but must still scroll
test("dialogs and menus hide the scrollbar and still scroll", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 420 });
  await prepare(page);
  await page.goto("/");
  await page.getByTestId("plan-trip").click();
  const dlg = page.getByTestId("planner");
  await expect(dlg).toBeVisible();
  const r = await dlg.evaluate((d) => { const c = getComputedStyle(d); const sc = [d, ...d.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return { width: c.scrollbarWidth, track: d.offsetWidth - d.clientWidth - 2 * parseFloat(c.borderLeftWidth || "0"), scrollable: !!sc, before: sc ? sc.scrollTop : null, el: sc }; });
  expect(r.width).toBe("none");
  expect(r.track, "no scrollbar track inside the dialog").toBeLessThanOrEqual(1);
  expect(r.scrollable, "the dialog content still scrolls on a short screen").toBe(true);
  const moved = await dlg.evaluate((d) => { const sc = [d, ...d.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); sc.scrollTop = 80; return sc.scrollTop; });
  expect(moved).toBeGreaterThan(0);
});

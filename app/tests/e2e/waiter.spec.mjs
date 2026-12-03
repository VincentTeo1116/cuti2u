// "Show the waiter" allergy card: content from the profile, staff language switch, answers, empty profile, save as image, screen lock, privacy, a11y.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, mockChat, send, signedInUi, openProfile } from "./helpers.mjs";

const PROFILE = { halal: true, vegetarian: false, allergens: ["peanut", "shellfish"], lang: null, name: "", style: null, use_style: true, setup: "skipped" };
// Seeds the profile once per test (a reload keeps what the app saved since).
async function seed(page, profile = PROFILE) {
  await page.addInitScript((p) => { try { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("cuti2u.profile.v1", JSON.stringify(p)); sessionStorage.setItem("seeded", "1"); } } catch { /* blocked */ } }, profile);
}
// Records screen wake-lock use (headless Chromium has no real one).
async function fakeWakeLock(page) {
  await page.addInitScript(() => {
    window.__wake = { req: 0, rel: 0, held: false };
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { window.__wake.req++; window.__wake.held = true; const s = { release: async () => { window.__wake.rel++; window.__wake.held = false; }, addEventListener() {} }; return s; } } });
  });
}
async function openFromSidebar(page) {
  if ((page.viewportSize()?.width || 1280) <= 900) await page.locator("#menuBtn").click();
  await page.getByTestId("account-open").click();
  await page.getByTestId("p-waiter").click();
  await expect(page.getByTestId("waiter-card")).toBeVisible();
}

test("the card shows the profile's needs in English by default, switches to Malay and Chinese, and remembers the choice", async ({ page }) => {
  await seed(page); await prepare(page); await signedInUi(page); await page.goto("/");
  await openFromSidebar(page);
  const card = page.getByTestId("wc-card");
  await expect(page.getByTestId("wc-lang-en")).toHaveAttribute("aria-checked", "true");
  await expect(card).toHaveAttribute("lang", "en");
  await expect(card).toContainText("Please check my food");
  await expect(card.locator("[data-allergen=peanut] strong")).toHaveText("Peanuts");
  await page.getByTestId("wc-lang-ms").click();
  await expect(card).toHaveAttribute("lang", "ms");
  await expect(card).toContainText("Tolong semak makanan saya");
  await expect(card.locator("[data-allergen=peanut] strong")).toHaveText("Kacang tanah");
  await expect(card.locator("[data-allergen=shellfish]")).toContainText("belacan");
  await expect(card.locator("[data-allergen]")).toHaveCount(2); // nothing the profile did not ask for
  await expect(page.getByTestId("wc-halal")).toContainText("halal");
  await expect(page.getByTestId("wc-veg")).toHaveCount(0);
  await expect(page.getByTestId("wc-summary")).toContainText(/Halal only, peanut, shellfish/i); // the user's own language
  await expect(page.getByTestId("wc-emergency")).toContainText("999");
  await page.getByTestId("wc-lang-zh").click();
  await expect(card).toHaveAttribute("lang", "zh-Hans");
  await expect(card.locator("[data-allergen=peanut] strong")).toHaveText("花生");
  await expect(page.getByTestId("wc-lang-zh")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowLeft"); // radio group: arrows move the choice
  await expect(page.getByTestId("wc-lang-ms")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("waiter-card")).toBeHidden();
  await expect(page.getByTestId("account-open")).toBeFocused(); // focus returns to the profile trigger
  await page.reload(); await openFromSidebar(page);
  await expect(page.getByTestId("wc-card")).toHaveAttribute("lang", "zh-Hans"); // the staff language is remembered
});

test("the waiter's answer is shown to the user in the user's language, and can be changed", async ({ page }) => {
  await seed(page); await prepare(page); await signedInUi(page); await page.goto("/");
  await openFromSidebar(page);
  await expect(page.getByTestId("wc-result")).toBeHidden();
  await page.getByTestId("wc-ans-yes").click();
  await expect(page.getByTestId("wc-result")).toContainText("Choose another dish");
  await expect(page.getByTestId("wc-result")).toHaveClass(/bad/);
  await expect(page.getByTestId("wc-ans-yes")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("wc-card")).toContainText("Thank you!");
  await page.getByTestId("wc-ans-no").click();
  await expect(page.getByTestId("wc-result")).toContainText("stay careful");
  await expect(page.getByTestId("wc-ans-yes")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("wc-ans-unsure").click();
  await expect(page.getByTestId("wc-result")).toContainText("Ask the cook");
  // switching the staff language starts a fresh question
  await page.getByTestId("wc-lang-zh").click();
  await expect(page.getByTestId("wc-result")).toBeHidden();
  await expect(page.getByTestId("wc-ans-no")).toHaveText("没有");
});

test("in the Chinese UI the user's parts are Chinese while the staff part stays as chosen", async ({ page }) => {
  await seed(page, { ...PROFILE, lang: "zh" }); await prepare(page); await signedInUi(page); await page.goto("/");
  await openFromSidebar(page);
  await expect(page.locator("#wcTitle")).toHaveText("把这个给服务员看");
  await expect(page.getByTestId("wc-card")).toHaveAttribute("lang", "en"); // staff default stays English; the tourist picks 中文 for Chinese-speaking staff
  await page.getByTestId("wc-ans-no").click();
  await expect(page.getByTestId("wc-result")).toContainText("服务员回答没有");
  await page.getByTestId("wc-lang-zh").click();
  await expect(page.getByTestId("wc-card")).toContainText("请帮我确认食物");
  await expect(page.locator("#wcTitle")).toHaveText("把这个给服务员看");
});

test("with nothing saved, the card asks what you cannot eat and saves it to the profile", async ({ page }) => {
  await prepare(page); await signedInUi(page); await page.goto("/");
  await openFromSidebar(page);
  await expect(page.getByTestId("wc-pick")).toBeVisible();
  await expect(page.getByTestId("wc-card")).toHaveCount(0);
  await page.getByTestId("wc-pick-go").click();
  await expect(page.locator("#toast")).toContainText("Tick at least one item");
  await page.getByTestId("wc-pick").getByLabel("Peanut").check();
  await page.getByTestId("wc-pick").getByLabel("Vegetarian").check();
  await page.getByTestId("wc-pick-go").click();
  await expect(page.getByTestId("wc-card").locator("[data-allergen=peanut]")).toBeVisible();
  await expect(page.getByTestId("wc-veg")).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("cuti2u.profile.v1")));
  expect(saved.allergens).toEqual(["peanut"]); expect(saved.vegetarian).toBe(true);
  await page.keyboard.press("Escape");
  // the same needs now show in My profile
  await openProfile(page);
  await expect(page.locator("#pVeg")).toBeChecked();
  await expect(page.locator("#pAl input[value=peanut]")).toBeChecked();
});

test("restaurant cards offer 'Ask the waiter' only when needs are saved; My profile opens the card too", async ({ browser }) => {
  for (const [profile, want] of [[PROFILE, 1], [{ ...PROFILE, halal: false, allergens: [] }, 0]]) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await seed(page, profile); await prepare(page); await signedInUi(page); await mockChat(page); await page.goto("/");
    await send(page, "halal lunch in Melaka");
    await expect(page.getByTestId("bot-text")).toContainText("great places");
    await expect(page.locator(".card").first()).toBeVisible();
    await expect(page.getByTestId("ask-waiter")).toHaveCount(want);
    if (want) {
      await page.getByTestId("ask-waiter").click();
      await expect(page.getByTestId("wc-card")).toContainText("Peanuts");
      await page.getByTestId("wc-close").click();
      await expect(page.getByTestId("ask-waiter")).toBeFocused();
      await openProfile(page);
      await page.getByTestId("p-waiter").click();
      await expect(page.getByTestId("wc-card")).toBeVisible();
      await expect(page.locator("#prof")).not.toHaveAttribute("open", "");
    }
    await ctx.close();
  }
});

test("saving a need from inside the card adds 'Ask the waiter' to restaurant cards already on screen", async ({ page }) => {
  await prepare(page); await signedInUi(page); await mockChat(page); await page.goto("/");
  await send(page, "halal lunch in Melaka");
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.getByTestId("ask-waiter")).toHaveCount(0);
  await openFromSidebar(page);
  await page.getByTestId("wc-pick").getByLabel("Egg").check();
  await page.getByTestId("wc-pick-go").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ask-waiter")).toHaveCount(1);
});

test.describe("save as image", () => {
  test.use({ acceptDownloads: true });
  test("downloads a PNG card in the chosen staff language", async ({ page }) => {
    await seed(page); await prepare(page); await page.goto("/");
    await openFromSidebar(page);
    await page.getByTestId("wc-lang-zh").click();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("wc-save-image").click()]);
    expect(dl.suggestedFilename()).toBe("allergy-card-zh.png");
    const buf = await (await import("node:fs")).promises.readFile(await dl.path());
    expect(buf.subarray(1, 4).toString()).toBe("PNG");
    expect(buf.length).toBeGreaterThan(10000);
    await expect(page.locator("#toast")).toContainText("saved as an image");
  });
});

test("the screen is kept on while the card is open and released when it closes", async ({ page }) => {
  await fakeWakeLock(page); await seed(page); await prepare(page); await page.goto("/");
  await openFromSidebar(page);
  await expect.poll(() => page.evaluate(() => window.__wake.held)).toBe(true);
  await page.getByTestId("wc-close").click();
  await expect.poll(() => page.evaluate(() => window.__wake.held)).toBe(false);
  expect(await page.evaluate(() => window.__wake.rel)).toBe(1);
});

test("without a wake lock (older browsers) the card still works", async ({ page }) => {
  await page.addInitScript(() => { try { delete Navigator.prototype.wakeLock; } catch { /* not present */ } });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await seed(page); await prepare(page); await page.goto("/");
  await openFromSidebar(page);
  await page.getByTestId("wc-ans-no").click();
  await expect(page.getByTestId("wc-result")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the card never sends the allergies anywhere", async ({ page }) => {
  await seed(page); await prepare(page); await page.goto("/");
  await page.waitForLoadState("networkidle");
  const sent = []; page.on("request", (r) => sent.push(r.url() + " " + (r.postData() || "")));
  await openFromSidebar(page);
  await page.getByTestId("wc-lang-zh").click();
  await page.getByTestId("wc-ans-unsure").click();
  await page.waitForTimeout(500);
  expect(sent.filter((s) => /api\//.test(s))).toEqual([]);
});

for (const [w, h] of [[375, 812], [320, 640]]) {
  test(`phone ${w}px: the card fills the screen, nothing overflows, answer buttons are big`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await seed(page, { ...PROFILE, vegetarian: true, allergens: ["peanut", "shellfish", "tree_nut", "gluten"] }); await prepare(page); await page.goto("/");
    await openFromSidebar(page);
    const box = await page.getByTestId("waiter-card").boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(w - 1);
    const o = await page.evaluate(() => { const d = document.querySelector("#waiter"); return { x: d.scrollWidth - d.clientWidth }; });
    expect(o.x).toBeLessThanOrEqual(0);
    for (const k of ["yes", "no", "unsure"]) { const b = await page.getByTestId("wc-ans-" + k).boundingBox(); expect(b.height).toBeGreaterThanOrEqual(56); expect(b.width).toBeGreaterThanOrEqual(80); }
    await page.getByTestId("wc-lang-zh").click();
    const o2 = await page.evaluate(() => { const d = document.querySelector("#waiter"); return d.scrollWidth - d.clientWidth; });
    expect(o2).toBeLessThanOrEqual(0);
  });
}

for (const scheme of ["light", "dark"]) {
  test(`axe is clean on the card and on the empty form (${scheme})`, async ({ browser }) => {
    for (const p of [PROFILE, null]) {
      const ctx = await browser.newContext({ colorScheme: scheme }); const page = await ctx.newPage();
      if (p) await seed(page, p);
      await prepare(page); await page.goto("/");
      await openFromSidebar(page);
      if (p) await page.getByTestId("wc-ans-yes").click();
      const r = await new AxeBuilder({ page }).include("#waiter").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => v.id + ": " + v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | "))).toEqual([]);
      await ctx.close();
    }
  });
}

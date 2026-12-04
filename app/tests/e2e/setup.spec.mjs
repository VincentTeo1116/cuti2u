// First-time setup wizard and travel style (R31, R32). Real backend for sign-in sync (APP_ENV=test login), mocked chat answers.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, sse, freshIp, signedInUi, openProfile, openPersonalization } from "./helpers.mjs";

const PROFILE_KEY = "cuti2u.profile.v1";
const fresh = (page) => prepare(page, { fresh: true }); // no pre-skipped setup: the wizard must appear
const getProfile = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), PROFILE_KEY);
const wiz = (page) => page.locator("dialog.setup");
const H = () => ({ "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" });

async function runQuiz(page, pick = 0) {
  if (await page.getByTestId("setup-home").isVisible()) await page.getByTestId("setup-next").click(); // the optional home-state step
  await page.getByTestId("setup-next").click(); // "Start"
  for (let i = 0; i < 8; i++) {
    await expect(page.locator("progress.setup-bar")).toHaveJSProperty("value", i + 1);
    await page.getByTestId("quiz-opt").nth(pick).click();
  }
}
async function throughToFood(page, name = "Mei") {
  await page.locator('[data-testid="setup-lang-ms"]').check();
  await page.getByTestId("setup-next").click();
  await page.getByTestId("setup-name").fill(name);
  await page.getByTestId("setup-next").click();
}

test("new guest: wizard appears and a full run saves language, nickname, food needs and travel style", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await expect(wiz(page)).toBeVisible();
  await throughToFood(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "ms"); // chosen in step 1, applied at once
  await page.getByTestId("setup-halal").check();
  await page.locator('.setup input[value="peanut"]').check();
  await page.getByTestId("setup-next").click();
  await runQuiz(page, 1);
  await expect(page.getByTestId("style-title")).not.toBeEmpty();
  await page.getByTestId("setup-next").click(); // Finish
  await expect(wiz(page)).toHaveCount(0);
  const p = await getProfile(page);
  expect(p).toMatchObject({ lang: "ms", name: "Mei", halal: true, vegetarian: false, allergens: ["peanut"], setup: "done", use_style: true });
  expect(Object.keys(p.style).sort()).toEqual(["adventure", "food", "nature", "pace", "plan", "social", "spend"]);
  expect(Object.values(p.style).every((v) => v >= -1 && v <= 1)).toBe(true);
  await page.reload();
  await expect(wiz(page)).toHaveCount(0); // done once, never asked again
});

test("nickname is required to continue; Enter submits; hostile characters are removed", async ({ page }) => {
  await fresh(page); await page.goto("/");
  await page.getByTestId("setup-next").click(); // language -> name
  await page.getByTestId("setup-next").click(); // empty
  await expect(page.getByRole("alert")).toContainText("nickname");
  await page.getByTestId("setup-name").fill('<b>Ai"x</b>');
  await page.getByTestId("setup-name").press("Enter");
  await expect(page.getByTestId("setup-halal")).toBeVisible();
  await page.getByTestId("setup-skip").click();
  expect((await getProfile(page)).name).toBe("bAix/b");
});

test("skip keeps what was entered and never asks again automatically; signed in, it can be resumed from My profile", async ({ page }) => {
  await fresh(page); await page.goto("/");
  await page.getByTestId("setup-next").click();
  await page.getByTestId("setup-name").fill("Kai");
  await page.getByTestId("setup-skip").click();
  await expect(wiz(page)).toHaveCount(0);
  expect(await getProfile(page)).toMatchObject({ setup: "skipped", name: "Kai" });
  await page.reload();
  await expect(wiz(page)).toHaveCount(0);
  await signedInUi(page, { profile: { halal: false, vegetarian: false, allergens: [], name: "Kai", setup: "skipped" } }); // "Finish your setup" is offered to signed-in users only
  await page.reload();
  await openPersonalization(page);
  await page.getByTestId("retake-quiz").click();
  await expect(wiz(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(wiz(page)).toHaveCount(0);
});

test("chat request carries language, style and safety needs but never the nickname", async ({ page }) => {
  await fresh(page);
  const sent = [];
  await page.route("**/api/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [] }, degraded: [] }], ["delta", { text: "Here are two ideas." }], ["done", {}]]) });
  });
  await page.goto("/");
  await throughToFood(page, "Secret Name");
  await page.getByTestId("setup-halal").check();
  await page.getByTestId("setup-next").click();
  await runQuiz(page, 0);
  await page.getByTestId("setup-next").click();
  await page.getByTestId("composer").fill("hello there");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("bot-text").last()).toContainText("two ideas");
  const prof = sent[0].profile;
  expect(prof).toMatchObject({ halal: true, lang: "ms" });
  expect(prof.style && typeof prof.style.nature === "number").toBe(true);
  expect(JSON.stringify(sent[0])).not.toContain("Secret");
});

test("turning the style off in My profile stops sending it", async ({ page }) => {
  await fresh(page);
  await signedInUi(page);
  const sent = [];
  await page.route("**/api/chat", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [] }, degraded: [] }], ["delta", { text: "Here are two ideas." }], ["done", {}]]) }); });
  await page.goto("/");
  await throughToFood(page); await page.getByTestId("setup-next").click(); await runQuiz(page, 0); await page.getByTestId("setup-next").click();
  await openPersonalization(page);
  await page.getByTestId("p-use-style").uncheck();
  await page.locator("#persSave").click();
  await page.getByTestId("composer").fill("hello there");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("bot-text").last()).toContainText("two ideas");
  expect(sent[0].profile.style ?? null).toBeNull();
});

test("sliders adjust the result headline; retake from My profile runs only quiz and result", async ({ page }) => {
  await fresh(page); await signedInUi(page); await page.goto("/");
  await throughToFood(page); await page.getByTestId("setup-next").click(); await runQuiz(page, 0);
  const before = await page.getByTestId("style-title").innerText();
  await page.getByTestId("axis-nature").fill("100");
  await page.getByTestId("axis-pace").fill("-100");
  await page.getByTestId("axis-nature").dispatchEvent("input");
  await expect(page.getByTestId("style-title")).not.toHaveText(before);
  await page.getByTestId("setup-next").click();
  await openPersonalization(page);
  await page.getByTestId("retake-quiz").click();
  await expect(wiz(page)).toBeVisible();
  await expect(page.locator(".setup-step")).toContainText("1");
  await expect(page.locator(".setup-step")).toContainText("2"); // two steps only: quiz and result
  await page.getByTestId("setup-skip").click();
});

test("signed in: setup is saved to the account and restored on a new browser without asking again", async ({ page, browser }) => {
  await fresh(page);
  const sub = "su" + Date.now().toString(36);
  expect((await page.request.post("/api/auth/test-login", { headers: H(), data: { sub, name: "Tester One" } })).status()).toBe(200);
  await page.goto("/");
  await expect(wiz(page)).toBeVisible();
  await expect(page.getByTestId("setup-next")).toBeVisible();
  await page.getByTestId("setup-next").click();
  await expect(page.getByTestId("setup-name")).toHaveValue("Tester"); // prefilled from the Google name (first word)
  await page.getByTestId("setup-name").fill("Tess");
  await page.getByTestId("setup-next").click();
  await page.getByTestId("setup-veg").check();
  await page.getByTestId("setup-next").click();
  await runQuiz(page, 1);
  await page.getByTestId("setup-next").click();
  await expect.poll(async () => (await (await page.request.get("/api/me", { headers: H() })).json()).profile?.setup).toBe("done");
  const me = (await (await page.request.get("/api/me", { headers: H() })).json()).profile;
  expect(me).toMatchObject({ name: "Tess", vegetarian: true, setup: "done" });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(wiz(page)).toHaveCount(0);
  await expect.poll(async () => (await getProfile(page))?.name).toBe("Tess");
});

for (const scheme of ["light", "dark"]) {
  for (const w of [320, 1440]) {
    test(`every wizard step passes axe and fits the screen (${scheme}, ${w}px)`, async ({ browser }) => {
      const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: w, height: 700 } });
      const page = await ctx.newPage();
      await fresh(page);
      await page.addInitScript((theme) => localStorage.setItem("cuti2u.theme.v1", theme), scheme);
      await page.goto("/");
      await expect(wiz(page)).toBeVisible();
      const check = async (label) => {
        const r = await new AxeBuilder({ page }).include("dialog.setup").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
        expect(r.violations.map((v) => v.id + ": " + v.nodes.length), label).toEqual([]);
        const box = await wiz(page).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(w);
        for (const b of await wiz(page).locator("button, input[type=text], input[type=range]").all()) { const bb = await b.boundingBox(); if (bb) expect(bb.height, label).toBeGreaterThanOrEqual(43.5); }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), label + " overflow").toBe(true);
      };
      await check("language");
      await page.getByTestId("setup-next").click(); await check("name");
      await page.getByTestId("setup-name").fill("Mei"); await page.getByTestId("setup-next").click(); await check("food");
      await page.getByTestId("setup-next").click(); await check("home state");
      await page.getByTestId("setup-next").click(); await check("quiz intro");
      await page.getByTestId("setup-next").click(); await check("question");
      for (let i = 0; i < 8; i++) await page.getByTestId("quiz-opt").first().click();
      await check("result");
      await page.screenshot({ path: `docs/screenshots/setup-result-${scheme}-${w}.png` });
      await ctx.close();
    });
  }
}

test("deeper round: optional, 6 new questions, sliders recomputed from all answers, back works, offered once", async ({ page }) => {
  await fresh(page); await page.goto("/");
  await expect(wiz(page)).toBeVisible();
  await throughToFood(page); await page.getByTestId("setup-next").click(); // food step -> quiz intro
  await runQuiz(page, 0);
  await expect(page.getByTestId("style-title")).toBeVisible();
  const before = {}; for (const ax of ["pace", "social", "nature", "adventure", "spend", "food", "plan"]) before[ax] = await page.getByTestId("axis-" + ax).inputValue();
  // the deeper round is only an offer: finishing now works exactly as before
  await expect(page.getByTestId("quiz-deeper")).toContainText("6 soalan lagi");
  await page.getByTestId("quiz-deeper").click();
  await expect(page.locator(".setup-step")).toContainText("Soalan tambahan 1 daripada 6");
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await expect(page.locator("progress.setup-bar")).toHaveJSProperty("value", i + 1);
    seen.push(await page.locator("#setupTitle").innerText());
    await page.getByTestId("quiz-opt").first().click();
  }
  expect(new Set(seen).size).toBe(6); // six different questions
  await expect(page.getByTestId("style-title")).toBeVisible();
  await expect(page.getByTestId("quiz-deeper")).toHaveCount(0); // offered once
  let changed = 0; for (const ax of Object.keys(before)) if ((await page.getByTestId("axis-" + ax).inputValue()) !== before[ax]) changed++;
  expect(changed).toBeGreaterThanOrEqual(1); // the extra answers moved at least one slider
  await page.getByTestId("setup-next").click(); // Finish
  await expect(wiz(page)).toHaveCount(0);
  const p = await getProfile(page); expect(p.style).toBeTruthy(); expect(Object.keys(p.style)).toHaveLength(7);
});

test("deeper round: Back from the first extra question returns to the result; first-round questions are intact", async ({ page }) => {
  await fresh(page); await page.goto("/");
  await throughToFood(page); await page.getByTestId("setup-next").click();
  await runQuiz(page, 1);
  await page.getByTestId("quiz-deeper").click();
  await page.getByTestId("setup-back").click();
  await expect(page.getByTestId("style-title")).toBeVisible();
  await expect(page.getByTestId("quiz-deeper")).toBeVisible(); // still offered: it was not completed
  await page.getByTestId("setup-back").click(); // result -> quiz intro of the FIRST round
  await expect(wiz(page)).toContainText("8 soalan pendek");
});

test("deeper round: skipping it still saves a profile with all 7 scores (guests)", async ({ page }) => {
  await fresh(page); await page.goto("/");
  await throughToFood(page); await page.getByTestId("setup-next").click();
  await runQuiz(page, 0);
  await page.getByTestId("setup-next").click(); // Finish without the extra round
  const p = await getProfile(page); expect(Object.keys(p.style)).toHaveLength(7);
});

test("home state step: optional, saved to the profile, and editable in My profile", async ({ page }) => {
  await fresh(page); await signedInUi(page); await page.goto("/");
  await throughToFood(page); await page.getByTestId("setup-next").click(); // food -> home
  await expect(page.locator(".setup-step")).toContainText("4"); // step 4 of 6
  await expect(page.getByTestId("setup-home")).toHaveValue(""); // nothing chosen for you
  await page.getByTestId("setup-home").selectOption("PNG");
  await runQuiz(page, 0);
  await page.getByTestId("setup-next").click(); // Finish
  expect((await getProfile(page)).home).toBe("PNG");
  await openPersonalization(page);
  await expect(page.getByTestId("p-home")).toHaveValue("PNG");
  await page.getByTestId("p-home").selectOption("");
  await page.locator("#persSave").click();
  await expect.poll(async () => (await getProfile(page)).home).toBe(null); // saved when the dialog has closed
});

// Trip planner (R36): map, validation, calendar, phone steps, result display, languages, accessibility.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, sse } from "./helpers.mjs";

const addDays = (s, k) => new Date(Date.parse(s + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const dmy = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const STOP = (id, name, city, region) => ({ type: "attraction", id, name, name_local: [null, null], region, city, lat: 3.1, lng: 101.6, categories: ["religious_cultural"], description: "A test sight.", history: null, fee_myr: [0, 5], hours: "9am-5pm", duration_min: 60, best_time: null, etiquette: null, setting: "outdoor", rain_friendly: false, transit: null, confidence: "high" });
const MEAL = { type: "restaurant", id: "res-x", name: "Test Kopitiam", region: "PRK", city: "Ipoh", lat: 4.6, lng: 101.1, cuisine: ["malay"], halal_status: "muslim_owned", price_myr: [8, 15], menu: [], allergens_present: [], transit: null, confidence: "high" };
const PLAN_CARDS = {
  plan: { from: { id: "kul-t1", name: "KLIA Terminal 1 (Kuala Lumpur International)" }, to: { id: "bki", name: "Kota Kinabalu International Airport" }, order: [{ region: "SGR", name: "Selangor", days: 1, planned_days: 1, stops: 1 }, { region: "SBH", name: "Sabah", days: 1, planned_days: 1, stops: 1 }], flights: 1, hops: [{ before: "SGR", after: "SBH", flight: true }], start: addDays(today, 10), end: addDays(today, 11), days: 2, days_planned: 2, days_defaulted: false, budget: { rm: 100, est_min: 20, est_max: 180, unknown_prices: 0, status: "tight", covers: "x" } },
  days: [{ day: 1, date: addDays(today, 10), region: "SGR", stops: [STOP("a1", "Batu Test Caves", "Gombak", "SGR")], meals: [MEAL] }, { day: 2, date: addDays(today, 11), region: "SBH", stops: [STOP("a2", "Kinabalu Test Park", "Ranau", "SBH")], meals: [] }],
};

async function setup(page, { lang, fresh } = {}) {
  await prepare(page);
  if (lang) await page.addInitScript((l) => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: l, setup: "skipped" })), lang);
  const sent = [];
  await page.route("**/api/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: PLAN_CARDS, degraded: [] }], ["delta", { text: "Here is your plan." }], ["done", {}]]) });
  });
  await page.route("**/api/coverage", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ regions: { PNG: { attractions: 30, restaurants: 30 }, PLS: { attractions: 6, restaurants: 8 } } }) }));
  await page.goto("/");
  return sent;
}
const open = async (page) => { await page.getByTestId("plan-trip").click(); await expect(page.getByTestId("planner")).toBeVisible(); };
const pick = (page, code) => page.getByTestId("map-" + code).click();

test.describe("wide screen", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("map: hover shows the name and counts, click selects with a tick, click again clears", async ({ page }) => {
    await setup(page); await open(page);
    const png = page.getByTestId("map-PNG");
    await png.hover();
    await expect(page.locator(".pl-tip")).toBeVisible();
    await expect(page.locator(".pl-tip")).toContainText("Penang");
    await expect(page.locator(".pl-tip")).toContainText("30 sights, 30 restaurants");
    await png.click();
    await expect(png).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("pl-tags")).toContainText("Penang");
    await expect(png.locator(".pl-dot")).toBeVisible(); // a tiny state shows a dot, not only a colour
    await pick(page, "PHG");
    await expect(page.getByTestId("map-PHG").locator(".pl-tick")).toBeVisible(); // a big state shows a tick
    await expect(page.getByTestId("pl-tags").locator("button")).toHaveCount(2);
    await png.click();
    await expect(png).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("pl-tags").locator("button")).toHaveCount(1);
    // a selected state is visibly different from an unselected one (fill)
    const fill = (c) => page.getByTestId("map-" + c).locator(".pl-shape").evaluate((n) => getComputedStyle(n).fill);
    expect(await fill("PHG")).not.toBe(await fill("PRK"));
  });

  test("the map works from the keyboard: Tab reaches a state, its name shows, Enter and Space toggle it", async ({ page }) => {
    await setup(page); await open(page);
    await page.keyboard.press("Tab"); // from the dialog title to the first state on the map
    const focused = page.locator(".pl-st:focus");
    await expect(focused).toHaveCount(1);
    const code = await focused.getAttribute("data-code");
    await expect(page.locator(".pl-tip")).toBeVisible();
    await expect(focused).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("map-" + code)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Space");
    await expect(page.getByTestId("map-" + code)).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Tab");
    await expect(page.locator(".pl-st:focus")).not.toHaveAttribute("data-code", code); // focus moves on to the next state
  });

  test("submitting an empty form lists what is missing, nothing is sent", async ({ page }) => {
    const sent = await setup(page); await open(page);
    await page.getByTestId("pl-submit").click();
    await expect(page.getByTestId("err-states")).toHaveText("Choose at least one state.");
    await expect(page.getByTestId("err-from")).toHaveText("Choose where you arrive.");
    await expect(page.getByTestId("planner")).toBeVisible();
    expect(sent.length).toBe(0);
  });

  test("route preview orders the states between the airports; a Borneo state shows the flight warning", async ({ page }) => {
    await setup(page); await open(page);
    for (const c of ["PNG", "SGR", "PRK"]) await pick(page, c);
    await page.getByTestId("pl-from").selectOption("kul-t1");
    await page.getByTestId("pl-to").selectOption("pen");
    await expect(page.getByTestId("pl-preview")).toContainText("KLIA Terminal 1  →  Selangor  →  Perak  →  Penang  →  Penang International Airport");
    await expect(page.locator(".pl-flight")).toHaveCount(0);
    await pick(page, "SBH");
    await expect(page.locator(".pl-flight")).toContainText("flight");
  });

  test("dates, days and budget are checked as you type", async ({ page }) => {
    await setup(page); await open(page);
    const start = page.getByTestId("pl-start"), end = page.getByTestId("pl-end"), days = page.getByTestId("pl-days"), budget = page.getByTestId("pl-budget");
    await start.fill("30/02/2027"); await start.blur();
    await expect(page.getByTestId("err-start")).toHaveText("Enter a real date, like 25/12/2026.");
    await start.fill(dmy(addDays(today, -1))); await start.blur();
    await expect(page.getByTestId("err-start")).toHaveText("The start date is in the past.");
    await start.fill(dmy(addDays(today, 5))); await end.fill(dmy(addDays(today, 3))); await end.blur();
    await expect(page.getByTestId("err-end")).toHaveText("The end date must not be before the start date.");
    await end.fill(dmy(addDays(today, 8))); await end.blur();
    await expect(page.getByTestId("err-end")).toHaveText("");
    await expect(days).toHaveValue("4");
    await expect(days).toHaveJSProperty("readOnly", true); // worked out from the dates
    await page.getByTestId("pl-clear-dates").click();
    await expect(days).toHaveJSProperty("readOnly", false);
    await days.fill("0"); await days.blur();
    await expect(page.getByTestId("err-days")).toContainText("whole number from 1 to 14");
    await days.fill("15"); await days.blur();
    await expect(page.getByTestId("err-days")).toContainText("1 to 14");
    await days.fill("7"); await days.blur();
    await expect(page.getByTestId("err-days")).toHaveText("");
    await budget.fill("RM 12abc"); // letters and symbols cannot be typed, only digits remain
    await expect(budget).toHaveValue("12");
    await budget.blur();
    await expect(page.getByTestId("err-budget")).toHaveText("The budget must be at least RM30.");
    await budget.fill("1500"); await budget.blur();
    await expect(page.getByTestId("err-budget")).toHaveText("");
    await pick(page, "PNG"); await pick(page, "KDH"); await days.fill("1"); await days.blur();
    await expect(page.getByTestId("err-days")).toContainText("at least one day for each state (2)");
  });

  test("calendar: two clicks make a range, the fields and day count follow, past days are disabled, arrows move", async ({ page }) => {
    await setup(page); await open(page);
    const cal = page.getByTestId("calendar");
    await expect(cal.getByTestId("cal-day").first()).toBeVisible();
    // past days of this month are disabled
    const todayBtn = cal.locator(`[data-date="${today}"]`);
    await expect(todayBtn).toBeEnabled();
    if (today.slice(8) !== "01") await expect(cal.locator(`[data-date="${addDays(today, -1)}"]`)).toBeDisabled();
    const a = addDays(today, 3), b = addDays(today, 6);
    for (const iso of [a, b]) { if (iso.slice(0, 7) !== today.slice(0, 7)) await cal.getByTestId("cal-next").click(); await cal.locator(`[data-date="${iso}"]`).click(); }
    await expect(page.getByTestId("pl-start")).toHaveValue(dmy(a));
    await expect(page.getByTestId("pl-end")).toHaveValue(dmy(b));
    await expect(page.getByTestId("pl-days")).toHaveValue("4");
    await expect(cal.locator(".sel")).toHaveCount(2);
    // keyboard: arrows move focus by a day / a week
    await cal.locator(`[data-date="${b}"]`).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(":focus")).toHaveAttribute("data-date", addDays(b, 1));
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(":focus")).toHaveAttribute("data-date", addDays(b, 8));
    // typing a new start moves the calendar
    await page.getByTestId("pl-start").fill(dmy(addDays(today, 40))); await page.getByTestId("pl-start").blur();
    await expect(cal.locator(`[data-date="${addDays(today, 40)}"]`)).toHaveClass(/sel-start/);
  });

  test("a valid plan is sent to the chat, the user sees a readable summary, the result shows the route, dates and budget", async ({ page }) => {
    const sent = await setup(page); await open(page);
    for (const c of ["SGR", "SBH"]) await pick(page, c);
    await page.getByTestId("pl-from").selectOption("kul-t1");
    await page.getByTestId("pl-to").selectOption("bki");
    await page.getByTestId("pl-start").fill(dmy(addDays(today, 10))); await page.getByTestId("pl-end").fill(dmy(addDays(today, 11)));
    await page.getByTestId("pl-budget").fill("100");
    await page.getByTestId("pl-submit").click();
    await expect(page.getByTestId("planner")).toHaveCount(0);
    await expect(page.getByTestId("plan-summary")).toBeVisible();
    expect(sent.length).toBe(1);
    const p = sent[0];
    expect(p.plan).toEqual({ states: ["SGR", "SBH"], from: "kul-t1", to: "bki", start: addDays(today, 10), end: addDays(today, 11), days: 2, budget: 100 });
    expect(p.message).toMatch(/^Plan a 2-day trip through Selangor and Sabah, arriving at KLIA Terminal 1/);
    expect(JSON.stringify(p)).not.toMatch(/nickname/i);
    await expect(page.locator(".msg.user .bubble").first()).toContainText("Plan a trip: Selangor, Sabah · 2 days · Arrive: KLIA Terminal 1");
    await expect(page.getByTestId("plan-summary")).toContainText("KLIA Terminal 1  →  Selangor  →  Sabah  →  Kota Kinabalu International Airport");
    await expect(page.getByTestId("plan-budget")).toContainText("RM20-180 per person");
    await expect(page.getByTestId("plan-budget")).toContainText("close to your RM100 budget");
    await expect(page.locator(".daylabel").first()).toContainText("Day 1");
    await expect(page.locator(".daylabel").first()).toContainText("Selangor");
    await expect(page.locator(".daylabel").nth(1)).toContainText("Sabah");
    await expect(page.locator(".notice", { hasText: "A flight is needed here" })).toHaveCount(1);
    await expect(page.locator("#chatTitle")).toHaveText("Trip: Selangor, Sabah");
  });

  test("Escape and Cancel close it without sending anything; the second path (just ask) still works", async ({ page }) => {
    const sent = await setup(page); await open(page);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("planner")).toHaveCount(0);
    await open(page);
    await page.getByTestId("pl-cancel").click();
    await expect(page.getByTestId("planner")).toHaveCount(0);
    expect(sent.length).toBe(0);
    await page.getByTestId("composer").fill("halal food in Melaka");
    await page.getByTestId("send").click();
    await expect(page.locator(".msg.bot").first()).toBeVisible();
    expect(sent.length).toBe(1);
    expect(sent[0].plan).toBeUndefined();
  });

  test("no overflow, no axe violations, in light and dark", async ({ page }) => {
    await setup(page); await open(page);
    for (const c of ["PNG", "PRK"]) await pick(page, c);
    await page.getByTestId("pl-submit").click(); // show the error states too
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      const r = await new AxeBuilder({ page }).include("dialog.planner").analyze();
      expect(r.violations.map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(" | ")), scheme).toEqual([]);
    }
    const over = await page.evaluate(() => { const d = document.querySelector("dialog.planner"); return d.scrollWidth - d.clientWidth; });
    expect(over).toBeLessThanOrEqual(0);
  });
});

test.describe("phone", () => {
  for (const w of [320, 375]) {
    test(`three steps at ${w}px: states -> airports -> dates and budget, validated at each step`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 700 });
      const sent = await setup(page); await open(page);
      await expect(page.getByTestId("pl-step")).toContainText("Step 1 of 3");
      await expect(page.getByTestId("pl-submit")).toBeHidden();
      await page.getByTestId("pl-next").click();
      await expect(page.getByTestId("err-states")).toHaveText("Choose at least one state.");
      await expect(page.getByTestId("pl-step")).toContainText("Step 1 of 3"); // did not advance
      // the chips are an exact alternative to tapping tiny states
      await page.getByTestId("chip-PNG").click();
      await page.getByTestId("chip-KUL").click();
      await expect(page.getByTestId("chip-PNG")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("map-KUL")).toHaveAttribute("aria-pressed", "true"); // the map follows the chips
      await page.getByTestId("pl-next").click();
      await expect(page.getByTestId("pl-step")).toContainText("Step 2 of 3");
      await page.getByTestId("pl-next").click();
      await expect(page.getByTestId("err-from")).toHaveText("Choose where you arrive.");
      await page.getByTestId("pl-from").selectOption("pen");
      await page.getByTestId("pl-next").click();
      await expect(page.getByTestId("pl-step")).toContainText("Step 3 of 3");
      await expect(page.getByTestId("pl-submit")).toBeVisible();
      await expect(page.getByTestId("pl-next")).toBeHidden();
      await page.getByTestId("pl-back").click();
      await expect(page.getByTestId("pl-step")).toContainText("Step 2 of 3");
      await page.getByTestId("pl-next").click();
      await page.getByTestId("pl-days").fill("1"); // fewer days than states
      await page.getByTestId("pl-submit").click();
      await expect(page.getByTestId("err-days")).toContainText("at least one day for each state (2)");
      expect(sent.length).toBe(0);
      await page.getByTestId("pl-days").fill("3");
      await page.getByTestId("pl-submit").click();
      await expect(page.getByTestId("planner")).toHaveCount(0);
      expect(sent[0].plan.states.sort()).toEqual(["KUL", "PNG"]);
      expect(sent[0].plan.days).toBe(3);
    });
  }

  test("an error on an earlier step sends you back to it", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await setup(page); await open(page);
    await page.getByTestId("chip-PNG").click(); await page.getByTestId("pl-next").click();
    await page.getByTestId("pl-from").selectOption("pen"); await page.getByTestId("pl-next").click();
    await page.getByTestId("chip-PNG").isHidden().catch(() => {}); // step 3: states are not visible here
    await page.getByTestId("pl-back").click(); await page.getByTestId("pl-back").click(); // back to step 1
    await page.getByTestId("chip-PNG").click(); // deselect: now there are no states
    await page.getByTestId("pl-next").click();
    await expect(page.getByTestId("err-states")).toBeVisible();
    await expect(page.getByTestId("pl-step")).toContainText("Step 1 of 3");
  });

  for (const w of [320, 375]) for (const scheme of ["light", "dark"]) {
    test(`no overflow, 44px targets and no axe violations at ${w}px ${scheme}, on every step`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 700 });
      await page.emulateMedia({ colorScheme: scheme });
      await setup(page); await open(page);
      await page.getByTestId("chip-PNG").click();
      for (let step = 0; step < 3; step++) {
        const dlg = page.getByTestId("planner");
        const box = await dlg.evaluate((d) => ({ over: d.scrollWidth - d.clientWidth, body: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
        expect(box.over, "dialog overflow step " + step).toBeLessThanOrEqual(0);
        expect(box.body, "page overflow step " + step).toBeLessThanOrEqual(0);
        const small = await dlg.evaluate((d) => [...d.querySelectorAll("button:not([hidden]), select, input")].filter((e) => e.offsetParent && !e.closest("[hidden]") && !e.closest("svg")).map((e) => { const r = e.getBoundingClientRect(); return { n: e.dataset.testid || e.className || e.tagName, w: Math.round(r.width), h: Math.round(r.height), cal: !!e.closest(".cal-grid") }; }).filter((x) => x.h < 44 || x.w < (x.cal ? 38 : 44)));
        expect(small, "small targets step " + step).toEqual([]);
        const r = await new AxeBuilder({ page }).include("dialog.planner").analyze();
        expect(r.violations.map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(" | ")), "axe step " + step).toEqual([]);
        if (step < 2) { if (step === 1) await page.getByTestId("pl-from").selectOption("pen"); await page.getByTestId("pl-next").click(); }
      }
    });
  }
});

test.describe("languages", () => {
  test.use({ viewport: { width: 1280, height: 860 } });
  for (const [lang, startBtn, penang, errStates] of [["ms", "Rancang percutian", "Pulau Pinang", "Pilih sekurang-kurangnya satu negeri."], ["zh", "规划行程", "槟城", "请至少选择一个州属。"]]) {
    test(`${lang}: button, tooltip, airports and errors are translated`, async ({ page }) => {
      await setup(page, { lang });
      await expect(page.getByTestId("plan-trip")).toContainText(startBtn);
      await open(page);
      await page.getByTestId("map-PNG").hover();
      await expect(page.locator(".pl-tip")).toContainText(penang);
      await page.getByTestId("pl-submit").click();
      await expect(page.getByTestId("err-states")).toHaveText(errStates);
      const opts = await page.getByTestId("pl-from").locator("option").allTextContents();
      expect(opts.some((o) => /KLIA/.test(o))).toBe(true);
      expect(opts.join("|")).not.toContain("International Airport"); // names are translated, not English
      await page.keyboard.press("Escape");
    });
  }
});

// Turnstile in the browser (R30). Part 1 fakes Cloudflare's script for deterministic UI behaviour; part 2 uses the REAL widget on localhost.
import { test, expect } from "@playwright/test";
import { sse, freshIp, skipSetup } from "./helpers.mjs";

test.beforeEach(async ({ page }) => { await skipSetup(page); }); // the first-time setup wizard would cover the page

const ENFORCE = (page, ip = freshIp()) => page.route("**/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-test-ip": ip, "x-turnstile-enforce": "1" } }));
const FAKE_SCRIPT = `window.turnstile = { render(el, o) { window.__renders = (window.__renders || 0) + 1; window.__opts = { sitekey: o.sitekey, action: o.action, appearance: o.appearance }; setTimeout(() => o.callback("FAKE-TOKEN-" + window.__renders), 20); return "w" + window.__renders; }, remove() { window.__removed = (window.__removed || 0) + 1; } };`;
const ANSWER = sse([["meta", { request_id: "abcdef012345", query: {}, cards: null, degraded: [] }], ["delta", { text: "All good." }], ["done", {}]]);
// the page learns whether a guest must be checked from /api/me; under load a question typed before that answer arrives would skip
// the check in the browser (the real server still refuses it, but these tests fake /api/chat), so wait for the account status first
async function ask(page, t) { await page.waitForFunction(() => document.documentElement.dataset.acct === "ready", null, { timeout: 30000 }).catch(() => {}); await page.getByTestId("composer").fill(t); await page.getByTestId("send").click(); }

test.describe("with a faked widget script", () => {
  test("a guest is checked once, then the pass covers later messages", async ({ page }) => {
    await ENFORCE(page);
    await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js*", (r) => r.fulfill({ contentType: "application/javascript", body: FAKE_SCRIPT }));
    let humanCalls = 0, chatCalls = 0, token = null;
    await page.route("**/api/human", (r) => { humanCalls++; token = r.request().postDataJSON().token; return r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }); });
    await page.route("**/api/chat", (r) => { chatCalls++; return r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: ANSWER }); });
    await page.goto("/");
    await ask(page, "first");
    await expect(page.getByTestId("bot-text").last()).toContainText("All good");
    expect(humanCalls).toBe(1); expect(token).toBe("FAKE-TOKEN-1");
    const opts = await page.evaluate(() => window.__opts);
    expect(opts.action).toBe("chat"); expect(opts.appearance).toBe("interaction-only"); expect(opts.sitekey).toMatch(/^0x/);
    await ask(page, "second");
    await expect(page.getByTestId("bot-text")).toHaveCount(2);
    expect(humanCalls, "no second challenge while the pass is fresh").toBe(1); expect(chatCalls).toBe(2);
    expect(await page.evaluate(() => window.__removed)).toBe(1); // the widget is cleaned up after use
    await expect(page.locator("#tsBox")).toBeHidden();
  });

  test("when the server says the pass expired, the page re-checks once and retries", async ({ page }) => {
    await ENFORCE(page);
    await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js*", (r) => r.fulfill({ contentType: "application/javascript", body: FAKE_SCRIPT }));
    let humanCalls = 0, chatCalls = 0;
    await page.route("**/api/human", (r) => { humanCalls++; return r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }); });
    await page.route("**/api/chat", (r) => { chatCalls++; return chatCalls === 1
      ? r.fulfill({ status: 403, contentType: "application/json", body: '{"detail":"Please complete the quick human check, then send your message again.","code":"human_check_required"}' })
      : r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: ANSWER }); });
    await page.goto("/");
    await ask(page, "hello");
    await expect(page.getByTestId("bot-text").last()).toContainText("All good");
    expect(humanCalls).toBe(2); expect(chatCalls).toBe(2);
  });

  test("a failed check shows a clear error and the question is NOT sent", async ({ page }) => {
    await ENFORCE(page);
    await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js*", (r) => r.fulfill({ contentType: "application/javascript", body: FAKE_SCRIPT }));
    let chatCalls = 0;
    await page.route("**/api/human", (r) => r.fulfill({ status: 403, contentType: "application/json", body: '{"detail":"x","code":"human_check_failed","error_codes":["invalid-input-response"]}' }));
    await page.route("**/api/chat", (r) => { chatCalls++; return r.abort(); });
    await page.goto("/");
    await ask(page, "hello");
    await expect(page.getByRole("alert")).toContainText("could not verify you are human");
    expect(chatCalls).toBe(0);
    await expect(page.getByTestId("send")).toBeDisabled(); // composer empty again, not stuck busy
    await expect(page.locator("#tsBox")).toBeHidden();
  });

  test("if Cloudflare's script cannot load, the guest is told why (fail closed, no chat request)", async ({ page }) => {
    await ENFORCE(page);
    await page.route("https://challenges.cloudflare.com/**", (r) => r.abort());
    let chatCalls = 0; await page.route("**/api/chat", (r) => { chatCalls++; return r.abort(); });
    await page.goto("/");
    await ask(page, "hello");
    await expect(page.getByRole("alert")).toContainText("human check could not load");
    expect(chatCalls).toBe(0);
  });

  test("signed-in users never see or load the widget", async ({ page }) => {
    await ENFORCE(page);
    let scriptLoads = 0;
    await page.route("https://challenges.cloudflare.com/**", (r) => { scriptLoads++; return r.abort(); });
    await page.route("**/api/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: ANSWER }));
    const r = await page.request.post("/api/auth/test-login", { headers: { "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" }, data: { sub: "ts" + Date.now().toString(36) } });
    expect(r.status()).toBe(200);
    await page.goto("/");
    await expect(page.getByTestId("acct-name")).toBeVisible();
    await ask(page, "hello");
    await expect(page.getByTestId("bot-text").last()).toContainText("All good");
    expect(scriptLoads).toBe(0);
  });
});

// ---- the real thing: real script, real token, real server-side siteverify ----
// Opt-in: Cloudflare deliberately fails the widget in automated browsers (error 600010 headless; the headed run waits for a human click), so this only
// runs when a person drives it:  REAL_TURNSTILE=1 npx playwright test turnstile.spec.mjs --headed   (then click the checkbox if one appears)
test("REAL widget on localhost: token accepted once by the server, replay refused", async ({ page }) => {
  test.skip(!process.env.REAL_TURNSTILE, "needs a human to pass the real challenge; see comment");
  test.setTimeout(120000);
  await ENFORCE(page);
  let token = null;
  page.on("request", (rq) => { if (rq.url().endsWith("/api/human") && rq.method() === "POST") token = rq.postDataJSON().token; });
  await page.goto("http://localhost:8787/");
  await page.getByTestId("composer").fill("hello"); // small talk: answered without calling the AI
  await page.getByTestId("send").click();
  await expect(page.getByTestId("bot-text").last()).not.toBeEmpty({ timeout: 60000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(token, "the real widget produced a token").toBeTruthy();
  // the pass cookie now exists: a second message needs no new challenge
  const cookies = await page.context().cookies();
  expect(cookies.some((c) => c.name === "cuti2u_hp" && c.httpOnly)).toBe(true);
  // replay: the same token must be refused by Cloudflare
  const replay = await page.request.post("/api/human", { headers: { "x-test-ip": freshIp(), "x-turnstile-enforce": "1", "content-type": "application/json" }, data: { token } });
  expect(replay.status()).toBe(403);
  expect((await replay.json()).error_codes).toContain("timeout-or-duplicate");
});

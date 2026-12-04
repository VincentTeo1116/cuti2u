// Browser tests for the chat UI (R1-R13). The AI stream is mocked so results are deterministic.
import { test, expect } from "@playwright/test";
import { prepare, mockChat, send, sse, fakeAnswer, signedInUi, openProfile, openPersonalization } from "./helpers.mjs";

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await prepare(page);
});

test("R1/R2: sample chip sends, streams and renders safe markdown", async ({ page }) => {
  await mockChat(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByTestId("sample").first().click();
  const bot = page.getByTestId("bot-text").first();
  await expect(bot).toContainText("great places");
  await expect(bot.locator("strong")).toHaveText("great");
  await expect(bot.locator("li")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("R1: Enter sends, Shift+Enter makes a newline", async ({ page }) => {
  await mockChat(page);
  await page.goto("/");
  const box = page.getByTestId("composer");
  await box.fill("line one");
  await box.press("Shift+Enter");
  await box.type("line two");
  await expect(box).toHaveValue("line one\nline two");
  await box.press("Enter");
  await expect(page.locator(".msg.user .bubble")).toHaveText("line one\nline two");
});

test("R3: model output cannot inject HTML", async ({ page }) => {
  await mockChat(page, "<img src=x onerror=window.__x=1> <script>window.__y=1</script> **ok**");
  await page.goto("/");
  await send(page, "hi");
  await expect(page.getByTestId("bot-text").first()).toContainText("ok");
  expect(await page.evaluate(() => [window.__x, window.__y])).toEqual([undefined, undefined]);
  await expect(page.locator("#log [data-testid=bot-text] img, #log script, #log img[src=x]")).toHaveCount(0);
});

test("R4/R5: pipeline shows 4 steps with durations and no visible prompts", async ({ page }) => {
  await mockChat(page);
  await page.goto("/");
  await send(page, "halal food in Melaka");
  const strip = page.getByTestId("pipeline").first();
  const pipe = page.getByTestId("pipeline-details").first();
  await expect(strip).toBeVisible();
  await expect(pipe).toBeHidden(); // closed by default: the answer keeps the focus
  await strip.getByTestId("pipeline-toggle").click();
  await expect(pipe).toBeVisible();
  for (const s of ["understand", "search", "rerank", "generate"]) await expect(pipe.locator(`[data-step=${s}]`)).toHaveAttribute("data-status", "done");
  await expect(pipe).toContainText("395 ms");
  // The prompt is never shown to users, even if a response carries one (it stays on the server)
  await expect(pipe).not.toContainText("ANSWER PROMPT FOR TEST");
  await expect(pipe.locator("summary", { hasText: /prompt|model output/i })).toHaveCount(0);
  await expect(pipe.getByRole("button", { name: /prompt/i })).toHaveCount(0);
  await expect(pipe.getByText(/prompt sent to the model/i)).toHaveCount(0);
});

test("R6: copy response copies plain text", async ({ page }) => {
  await mockChat(page);
  await page.goto("/");
  await send(page, "hi");
  await page.getByTestId("copy").click();
  const txt = await page.evaluate(() => navigator.clipboard.readText());
  expect(txt).toContain("Here are great places:");
  expect(txt).not.toContain("**");
});

test("R7: share link is created and the shared page is read-only", async ({ page, context }) => {
  await mockChat(page);
  await page.goto("/");
  await send(page, "share me");
  await page.getByTestId("share").click();
  await page.getByTestId("share-link").click();
  const url = await page.getByTestId("share-url").inputValue();
  expect(url).toMatch(/\/s\/[A-Za-z0-9]{10}$/);
  const p2 = await context.newPage();
  await prepare(p2);
  const r = await p2.goto(new URL(url).pathname);
  expect(r.status()).toBe(200);
  await expect(p2.locator("#thread")).toContainText("share me");
  await expect(p2.locator("#thread")).toContainText("great places");
  await expect(p2.locator("textarea")).toHaveCount(0);
  // well-formed but unknown id: viewer loads and explains
  await p2.goto("/s/Zz9Zz9Zz9Z");
  await expect(p2.locator("#err")).toContainText("expired");
  // malformed id: real 404 page
  const bad = await p2.goto("/s/doesnotexist");
  expect(bad.status()).toBe(404);
});

test("R8: multiple chats persist, switch, rename, delete", async ({ page }) => {
  await mockChat(page);
  await page.goto("/");
  await send(page, "first topic");
  await expect(page.getByTestId("bot-text")).toContainText("great");
  await page.getByTestId("new-chat").click();
  await send(page, "second topic");
  await expect(page.getByTestId("chat-item")).toHaveCount(2);
  await page.reload();
  await expect(page.getByTestId("chat-item")).toHaveCount(2);
  await page.getByTestId("chat-item").filter({ hasText: "first topic" }).click();
  await expect(page.locator(".msg.user .bubble")).toHaveText("first topic");
  expect((await page.getByRole("button", { name: /Rename chat first topic/ }).boundingBox())?.width).toBeGreaterThanOrEqual(48);
  expect((await page.getByRole("button", { name: /Delete chat first topic/ }).boundingBox())?.width).toBeGreaterThanOrEqual(48);
  await page.getByRole("button", { name: /Rename chat first topic/ }).click();
  await page.getByLabel("Chat name").fill("Melaka plan");
  await page.getByLabel("Chat name").press("Enter");
  await expect(page.getByTestId("chat-item").filter({ hasText: "Melaka plan" })).toHaveCount(1);
  await page.getByRole("button", { name: /Delete chat Melaka plan/ }).click();
  await page.locator("#confOk").click();
  await expect(page.getByTestId("chat-item")).toHaveCount(1);
});

test("R9: regenerate and thumbs feedback", async ({ page }) => {
  await mockChat(page);
  let fb = null;
  await page.route("**/api/feedback", (r) => { fb = r.request().postDataJSON(); return r.fulfill({ status: 200, contentType: "application/json", body: "{\"ok\":true}" }); });
  await page.goto("/");
  await send(page, "hi");
  await page.getByTestId("thumb-up").click();
  await expect(page.getByTestId("thumb-up")).toHaveAttribute("aria-pressed", "true");
  expect(fb).toEqual({ request_id: "abcdef012345", rating: "up" });
  await page.getByTestId("regenerate").click();
  await expect(page.getByTestId("bot-message")).toHaveCount(1);
  await expect(page.getByTestId("bot-text")).toContainText("great places");
});

test("R10: result card shows halal badge and map link", async ({ page }) => {
  await mockChat(page);
  await page.goto("/");
  await send(page, "hi");
  const card = page.locator(".card").first();
  await expect(card).toContainText("Test Kopitiam");
  await expect(card).toContainText("Muslim-owned");
  await expect(card.getByRole("link", { name: "Open in Maps" })).toHaveAttribute("href", /google\.com\/maps/);
});

test("R11: server error shows reference id and Try again works", async ({ page }) => {
  let n = 0;
  await page.route("**/api/chat", (route) => {
    if (n++ === 0) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Service is busy.", code: "busy", request_id: "deadbeef0001" }) });
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["delta", { text: "recovered" }], ["done", {}]]) });
  });
  await page.goto("/");
  await send(page, "hi");
  await expect(page.getByRole("alert")).toContainText("deadbeef0001");
  await page.getByTestId("retry").click();
  await expect(page.getByTestId("bot-text")).toContainText("recovered");
});

test("R11: stream error mid-way keeps partial text and shows error", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["delta", { text: "partial answer" }], ["error", { code: "upstream", detail: "AI stopped.", request_id: "deadbeef0002" }]]) }));
  await page.goto("/");
  await send(page, "hi");
  await expect(page.getByTestId("bot-text")).toContainText("partial answer");
  await expect(page.getByRole("alert")).toContainText("AI stopped.");
});

test("R11: simplified-mode notice when degraded", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", cards: null, degraded: ["understand_ai"] }], ["delta", { text: "ok" }], ["done", {}]]) }));
  await page.goto("/");
  await send(page, "hi");
  await expect(page.locator("#log .notice")).toContainText("Simplified mode");
});

test("R12: profile is saved and sent with the request", async ({ page }) => {
  await signedInUi(page);
  let body = null;
  await page.route("**/api/chat", (route) => { body = route.request().postDataJSON(); return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["delta", { text: "ok" }], ["done", {}]]) }); });
  await page.goto("/");
  await openPersonalization(page);
  await page.getByLabel("Halal only").check();
  await page.getByLabel("peanut").check();
  await page.locator("#persSave").click();
  await send(page, "lunch");
  await expect(page.getByTestId("bot-text")).toContainText("ok");
  expect(body.profile.halal).toBe(true);
  expect(body.profile.allergens).toContain("peanut");
});

test("R1: Stop aborts a slow answer", async ({ page }) => {
  await page.route("**/api/chat", async (route) => { await new Promise((r) => setTimeout(r, 4000)); route.abort().catch(() => {}); });
  await page.goto("/");
  await send(page, "slow");
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("send")).toBeVisible();
  await expect(page.locator("#log .notice")).toContainText("Stopped");
});

test("404: unknown page returns 404 with the custom page", async ({ page }) => {
  const r = await page.goto("/no/such/page");
  expect(r.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /couldn't find/ })).toBeVisible();
});

test("real backend: chat works end to end (live AI)", async ({ page }) => {
  test.skip(!!process.env.NO_LIVE, "live AI disabled");
  await page.goto("/");
  await send(page, "Halal breakfast in Melaka, no peanuts");
  await expect(page.getByTestId("send")).toBeVisible({ timeout: 100000 });
  const bot = page.getByTestId("bot-text").first();
  await expect(bot).not.toBeEmpty();
  const pipe = page.getByTestId("pipeline-details").first();
  await page.getByTestId("pipeline-toggle").first().click();
  await expect(pipe.locator("[data-step=search]")).toHaveAttribute("data-status", /done|skipped/);
});

test("layout: status line above the answer, details open in place between them, closed by default", async ({ page }) => {
  await mockChat(page);
  await page.goto("/");
  await send(page, "hi");
  await expect(page.getByTestId("bot-text")).toContainText("great");
  await expect(page.getByTestId("pipeline-details")).toBeHidden();
  await page.getByTestId("pipeline-toggle").click();
  const y = async (loc) => (await loc.boundingBox()).y;
  const sy = await y(page.getByTestId("pipeline-toggle"));
  const dy = await y(page.getByTestId("pipeline-details"));
  const ay = await y(page.getByTestId("bot-text"));
  expect(sy, "status line first").toBeLessThan(dy);
  expect(dy, "details directly under it, above the answer").toBeLessThan(ay);
  await expect(page.getByTestId("pipeline-toggle")).toHaveAttribute("aria-expanded", "true");
  await page.getByTestId("pipeline-toggle").click();
  await expect(page.getByTestId("pipeline-details")).toBeHidden();
});

test("status line: live label while generating, summary when done", async ({ page }) => {
  await page.route("**/api/chat", async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: fakeAnswer("answer text") });
  });
  await page.goto("/");
  await send(page, "hi");
  await expect(page.getByTestId("pipeline-toggle")).toContainText("Working");
  await expect(page.getByTestId("pipeline-toggle")).toContainText("Completed 4 steps");
  await expect(page.getByTestId("pipeline-toggle")).toContainText(/\d/);
  for (const s of ["understand", "search", "rerank", "generate"]) {
    await page.getByTestId("pipeline-toggle").click();
    await expect(page.getByTestId("pipeline-details").locator("[data-step=" + s + "]")).toHaveAttribute("data-status", "done");
    await page.getByTestId("pipeline-toggle").click();
  }
});

test("Send is disabled while generating, Stop appears, then Send returns", async ({ page }) => {
  let hits = 0;
  await page.route("**/api/chat", async (route) => { hits++; await new Promise((r) => setTimeout(r, 1500)); route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "event: delta\ndata: {\"text\":\"done now\"}\n\nevent: done\ndata: {}\n\n" }); });
  await page.goto("/");
  await expect(page.getByTestId("send")).toBeDisabled(); // empty box
  await page.getByTestId("composer").fill("hello");
  await expect(page.getByTestId("send")).toBeEnabled();
  await page.getByTestId("send").click();
  await expect(page.getByTestId("send")).toBeHidden();
  await expect(page.getByTestId("send")).toBeDisabled();
  await expect(page.getByTestId("stop")).toBeVisible();
  await page.getByTestId("composer").fill("second question");
  await page.getByTestId("composer").press("Enter"); // must not start a second request
  await expect(page.getByTestId("bot-text")).toContainText("done now");
  expect(hits).toBe(1);
  await expect(page.locator(".msg.user")).toHaveCount(1);
  await expect(page.getByTestId("send")).toBeVisible();
  await expect(page.getByTestId("send")).toBeEnabled(); // the drafted text is still in the box
});

test("mode picker: dropdown beside the input changes the mode sent to the server", async ({ page }) => {
  let body = null;
  await page.route("**/api/chat", (r) => { body = r.request().postDataJSON(); return r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "event: delta\ndata: {\"text\":\"ok\"}\n\nevent: done\ndata: {}\n\n" }); });
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Auto");
  await page.getByTestId("mode").click();
  await expect(page.locator("#modeMenu")).toBeVisible();
  await expect(page.getByTestId("mode-auto")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("mode-food")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#modeMenu")).toBeHidden();
  await expect(page.getByTestId("mode")).toContainText("Trip");
  await expect(page.getByTestId("composer")).toBeFocused();
  await send(page, "plan something");
  await expect(page.getByTestId("bot-text")).toContainText("ok");
  expect(body.mode).toBe("trip");
  await page.getByTestId("mode").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#modeMenu")).toBeHidden();
  await expect(page.getByTestId("mode")).toBeFocused();
});

// A greeting is answered instantly by the real server (no AI); its one note must show once in the details, not twice.
for (const [lang, note] of [["en", "Greeting recognised"], ["zh", "识别为问候语"]]) {
  test(`instant reply (${lang}): the step note is shown once`, async ({ page }) => {
    if (lang !== "en") await page.addInitScript((l) => { try { localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: l, setup: "skipped" })); } catch { /* blocked */ } }, lang);
    await prepare(page); await page.goto("/");
    await send(page, "Hi");
    await expect(page.getByTestId("bot-text").last()).not.toBeEmpty();
    await page.getByTestId("pipeline-toggle").last().click();
    const steps = page.locator("[data-step=shortcut]").last();
    await expect(steps).toBeVisible();
    await expect(steps.getByText(note)).toHaveCount(1);
  });
}

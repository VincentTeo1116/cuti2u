// Chat sync lifecycle on a shared computer: sign-out clears this browser, sign-in recovers everything, unsynced chats retry by themselves,
// and one account's chats are never shown to (or merged into) another account. Real backend (APP_ENV=test login), mocked answers.
import { test, expect } from "@playwright/test";
import { prepare, sse, freshIp, openProfile } from "./helpers.mjs";

const H = () => ({ "x-test-ip": freshIp(), "x-requested-with": "cuti2u", "content-type": "application/json" });
async function mockAnswer(page) {
  await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { request_id: "abcdef012345", query: {}, cards: { items: [] }, degraded: [] }], ["delta", { text: "Here are two ideas." }], ["done", {}]]) }));
}
async function login(page, sub) {
  const r = await page.request.post("/api/auth/test-login", { headers: H(), data: { sub, name: "Tester " + sub } });
  expect(r.status()).toBe(200);
  return (await r.json()).user_id;
}
const uniq = () => "cs" + Date.now().toString(36) + Math.floor(Math.random() * 1000);
async function ask(page, text) {
  await page.getByTestId("composer").fill(text);
  await page.getByTestId("send").click();
  await expect(page.getByTestId("bot-text").last()).toContainText("two ideas");
}
const remoteChats = async (page) => (await (await page.request.get("/api/chats", { headers: H() })).json()).chats;
const localRaw = (page) => page.evaluate(() => ({ chats: localStorage.getItem("cuti2u.chats.v2") || "", owner: localStorage.getItem("cuti2u.owner") }));

test("guest chat joins the account at sign-in; sign-out clears this browser; sign-in again brings it all back", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await page.goto("/");
  await ask(page, "guest question alpha");
  const sub = uniq(); await login(page, sub);
  await page.reload();
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1); // the guest chat was adopted by the account

  await openProfile(page);
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("sign-in")).toBeVisible();
  const raw = await localRaw(page);
  expect(raw.chats).not.toContain("alpha"); // nothing of the account is left in this browser
  expect(raw.owner).toBeNull();
  await expect(page.getByTestId("chat-item").filter({ hasText: "alpha" })).toHaveCount(0);

  await login(page, sub); await page.reload();
  await expect(page.getByTestId("chat-item").filter({ hasText: "alpha" })).toHaveCount(1); // recovered from the server
});

test("a chat that failed to sync is retried automatically when the connection returns", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  await page.goto("/");
  const block = (route) => route.abort();
  await page.route("**/api/chats/*", block);
  await ask(page, "offline question beta");
  expect(await remoteChats(page)).toHaveLength(0); // never reached the server
  await page.unroute("**/api/chats/*", block);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
  // and it is now marked as synced locally, so it is not pushed again
  await expect.poll(async () => (await localRaw(page)).chats.includes('"synced"')).toBe(true);
});

test("signing out with unsynced chats warns first; cancel keeps everything, confirm clears", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  await page.goto("/");
  await page.route("**/api/chats/*", (route) => route.abort());
  await ask(page, "unsaved question gamma");
  await openProfile(page);
  await page.getByTestId("sign-out").click();
  await expect(page.locator("#confirm")).toBeVisible();
  await expect(page.locator("#confTitle")).toContainText("not saved yet");
  await page.locator("#confirm button[value=cancel]").click();
  await expect(page.getByTestId("sign-out")).toBeVisible(); // still signed in
  expect((await localRaw(page)).chats).toContain("gamma");

  await page.getByTestId("sign-out").click();
  await page.locator("#confOk").click();
  await expect(page.getByTestId("sign-in")).toBeVisible();
  expect((await localRaw(page)).chats).not.toContain("gamma");
});

test("another account signing in on the same browser never sees or inherits the first account's chats", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  const a = uniq(), b = uniq();
  await login(page, a);
  await page.goto("/");
  await ask(page, "private question of account A");
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
  const idB = await login(page, b); // the session is replaced without a sign-out (e.g. the cookie was swapped)
  await page.reload();
  await expect(page.getByTestId("chat-item").filter({ hasText: "account A" })).toHaveCount(0);
  expect((await localRaw(page)).chats).not.toContain("account A");
  expect((await localRaw(page)).owner).toBe(idB);
  expect(await remoteChats(page)).toHaveLength(0); // nothing was pushed into B's account
});

test("a session that ended (cookie gone) does not leave the account's chats visible", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  await page.goto("/");
  await ask(page, "expired session delta");
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByTestId("sign-in")).toBeVisible();
  expect((await localRaw(page)).chats).not.toContain("delta");
});

test("a chat deleted on another device disappears here at the next sign-in sync", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  await page.goto("/");
  await ask(page, "to be deleted epsilon");
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
  const id = (await remoteChats(page))[0].id;
  expect((await page.request.delete("/api/chats/" + id, { headers: H() })).status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId("chat-item").filter({ hasText: "epsilon" })).toHaveCount(0);
});

test("when /api/me cannot be reached (offline) the local chats are kept, not wiped", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  await page.goto("/");
  await ask(page, "keep me zeta");
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
  await page.route("**/api/me", (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId("chat-item").filter({ hasText: "zeta" })).toHaveCount(1);
  expect((await localRaw(page)).owner).not.toBeNull();
});

test("deleting the account keeps this browser's chats as plain guest chats that a new account can adopt", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  await page.goto("/");
  await ask(page, "survivor question eta");
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
  await openProfile(page);
  await page.getByTestId("delete-account").click();
  await page.locator("#confOk").click();
  await expect(page.getByTestId("sign-in")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("chat-item").filter({ hasText: "eta" })).toHaveCount(1);
  await login(page, uniq()); await page.reload(); // a brand-new account adopts them (they are not treated as "deleted elsewhere")
  await expect(page.getByTestId("chat-item").filter({ hasText: "eta" })).toHaveCount(1);
  await expect.poll(async () => (await remoteChats(page)).length).toBe(1);
});

// Regression (found under load): the sign-in sync must not drop a chat that was uploaded while it ran, and must not redraw the chat
// (closing an open menu) when all it did was upload.
test("a slow sign-in sync keeps the chat being used and does not close an open menu", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  await login(page, uniq());
  let release; const gate = new Promise((r) => { release = r; });
  await page.route("**/api/chats", async (route) => { // the server makes the list now (without the new chat) but it arrives late
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch(); const body = await res.text(); await gate; await route.fulfill({ response: res, body });
  });
  await page.goto("/");
  await ask(page, "food in Melaka");
  await page.getByTestId("share").last().click();
  await expect(page.locator(".menu")).toBeVisible();
  release();
  await page.waitForTimeout(1500); // the sync finishes: merges, uploads
  await expect(page.locator(".menu"), "an upload alone does not redraw the chat").toBeVisible();
  await expect(page.getByTestId("bot-text")).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId("bot-text").last(), "the chat survived the sync").toContainText("two ideas");
  await page.unrouteAll({ behavior: "ignoreErrors" }); // a list request still held by the route when the test ends must not fail the next test
});

test("a chat too long for the account says so (not 'offline'), is not retried, and sign-out names the real reason", async ({ page }) => {
  await prepare(page); await mockAnswer(page);
  const sub = uniq(); await login(page, sub);
  let puts = 0;
  await page.route("**/api/chats/*", (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    puts++;
    return route.fulfill({ status: 413, headers: { "content-type": "application/json" }, body: JSON.stringify({ detail: "This chat is too large to sync.", code: "payload_too_large", request_id: "abcdef012345" }) });
  });
  await page.goto("/");
  await ask(page, "a very long chat");
  await expect(page.getByText("This chat is too long to save to your account. It stays in this browser; start a new chat to keep syncing.")).toBeVisible();
  const before = puts;
  await openProfile(page);
  await page.getByTestId("sign-out").click();
  await expect(page.getByText("1 chat is too long to save to your account. If you sign out now, it will be lost from this browser.")).toBeVisible();
  expect(puts).toBe(before); // not retried: it would fail the same way
  await expect(page.getByText(/are you offline/)).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

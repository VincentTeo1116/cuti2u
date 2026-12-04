// Shared helpers for the browser tests.
let n = 0;
export const freshIp = () => `10.7.${Math.floor(++n / 250)}.${n % 250}`;

// Pre-skips the first-time setup wizard (profile.setup = "skipped") so it does not cover the page under test. Never overwrites a profile a test seeded.
export async function skipSetup(page) {
  await page.addInitScript(() => {
    try { if (!localStorage.getItem("cuti2u.profile.v1")) localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], setup: "skipped" })); } catch { /* storage blocked */ }
  });
}
// Gives every request a unique client IP (test mode only) so the per-IP rate limit never interferes, and optionally injects faults.
// Unless fresh:true the setup wizard is pre-skipped (see skipSetup).
export async function prepare(page, { fault, fresh } = {}) {
  if (!fresh) await skipSetup(page);
  const ip = freshIp();
  await page.route("**/api/**", (route) => {
    const headers = { ...route.request().headers(), "x-test-ip": ip };
    if (fault) headers["x-fault"] = fault;
    return route.continue({ headers });
  });
}
export async function signedInUi(page, { name = "Test User", email = "test@example.test", picture = null, profile = null } = {}) {
  await page.route("**/api/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      signed_in: true,
      user: { id: "ui-test-user", name, email, picture },
      profile,
    }),
  }));
}
// Layout since 3f9863b: the sliders button opens Settings (#prof: theme, language, sign-out, delete, Personalization link); the
// sidebar account button (signed in) opens Personalization (#pers: halal, allergens, home, style, allergy card); My trips is in the sidebar.
async function showSidebar(page) {
  const sidebarOpen = await page.locator("#sidebar").evaluate((sidebar) => sidebar.classList.contains("open"));
  if ((page.viewportSize()?.width || 1280) <= 900 && !sidebarOpen) await page.locator("#menuBtn").click();
}
export async function openProfile(page) { // Settings
  await showSidebar(page);
  await page.getByTestId("settings-open").click();
  await page.locator("#prof").waitFor();
}
export async function openPersonalization(page) {
  await showSidebar(page);
  const account = page.getByTestId("account-open");
  if (await account.isVisible()) await account.click();
  else { await page.getByTestId("settings-open").click(); await page.getByTestId("pers-open").click(); } // guests: through Settings
  await page.locator("#pers").waitFor();
}
export async function openTrips(page) {
  if (await page.locator("#prof").evaluate((dialog) => dialog.open)) await page.locator("#profClose").click();
  await showSidebar(page);
  await page.getByTestId("trips-open").click();
}

// A deterministic fake /api/chat stream (used to test UI behaviour without calling the AI).
export function sse(events) {
  return events.map(([ev, d]) => `event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`).join("");
}
export const FAKE_CARD = { type: "restaurant", id: "res-x", name: "Test Kopitiam", region: "MLK", city: "Melaka", lat: 2.19, lng: 102.25, cuisine: ["malay"], halal_status: "muslim_owned", price_myr: [8, 15], menu: ["Nasi lemak RM8"], allergens_present: ["egg"], transit: null, confidence: "high" };
export const fakeAnswer = (text, extra = {}) => sse([
  ["trace", { step: "understand", status: "start", t: 5 }],
  ["trace", { step: "understand", status: "done", t: 400, ms: 395, method: "ai", model: "ilmu-mini-v3.3", system: "SYSTEM PROMPT FOR TEST", user: "q", raw: "{\"intent\":\"food\"}", result: { intent: "food", region: "MLK" } }],
  ["trace", { step: "search", status: "done", t: 500, ms: 80, kind: "restaurants", filters: ["region = MLK"], sql_rows: 20, candidates: 18, method: "semantic", top: [{ name: "Test Kopitiam", score: 0.71 }] }],
  ["trace", { step: "rerank", status: "done", t: 700, ms: 190, method: "ai", model: "bge-reranker", inputs: 15, results: [{ name: "Test Kopitiam", relevance: 0.93, before: 3 }] }],
  ["meta", { request_id: "abcdef012345", query: {}, cards: { items: [FAKE_CARD] }, degraded: [] }],
  ["trace", { step: "generate", status: "start", t: 720, model: "ilmu-mini-v3.3", prompt: "ANSWER PROMPT FOR TEST", prompt_chars: 22, prompt_clipped: false }],
  ["delta", { text: text.slice(0, Math.ceil(text.length / 2)) }],
  ["delta", { text: text.slice(Math.ceil(text.length / 2)) }],
  ["trace", { step: "generate", status: "done", t: 1500, ms: 780, method: "ai", ttft_ms: 300, chars: text.length, model: "ilmu-mini-v3.3" }],
  ...(extra.events || []),
  ["done", {}],
]);
export async function mockChat(page, text = "Here are **great** places:\n- Test Kopitiam\n- Another place") {
  await page.route("**/api/chat", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: fakeAnswer(text) }));
}
export async function send(page, text) {
  await page.getByTestId("composer").fill(text);
  await page.getByTestId("send").click();
}

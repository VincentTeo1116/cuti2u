// Voice helper (R37-R42): the dialog, consent, Listen to a local (record -> transcribe -> explain), Speak for me (make it local ->
// confirm -> Show text / Play), the chat mic, and the fallbacks when the microphone or a voice service fails.
// Chromium's fake microphone gives a real recording (a tone); the voice API calls are stubbed, so no ILMU audio is billed.
import { test, expect } from "@playwright/test";
import { prepare } from "./helpers.mjs";
import AxeBuilder from "@axe-core/playwright";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["microphone"] });

const json = (body, status = 200) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const SPEAK_OK = {
  malay: "Dua teh tarik, kurang manis, bungkus.",
  intent: { items: [{ src: "Two teh tarik", ms: "Dua teh tarik", qty: 2, mods: [{ attr: "sugar", level: "less", ms: "kurang manis" }] }], takeaway: true, destination: null, directions: [], price: null, datetime: null, negations: [], other: [], ambiguous: [] },
  check: { status: "ok", issues: [] },
};
const EXPLAIN_OK = {
  meaning: "They are ordering a hot milk tea to take away.", translation: "Boss, one teh tarik, takeaway.",
  expressions: [{ term: "tapau", basis: "checked", id: "tapau", literal: "pack up", meaning: "Takeaway.", usage: "Said at any stall.", here: "Takeaway", possible: [] }],
};

// Each test calls prepare() FIRST: its catch-all "**/api/**" route must be registered before the stubs, or it takes priority over them.
async function openVoice(page, { consent = true, w = 375 } = {}) {
  await page.setViewportSize({ width: w, height: 800 });
  if (consent) await page.addInitScript(() => localStorage.setItem("cuti2u.voice.consent.v1", "1"));
  await page.goto("/");
  await page.getByTestId("voice").click();
  await expect(page.getByTestId("voice-dialog")).toBeVisible();
}

test("dialog: opens from the composer, asks for consent once before recording, two tabs, closes; readable (axe) at 320px", async ({ page }) => {
  await prepare(page);
  await openVoice(page, { consent: false, w: 320 });
  const d = page.getByTestId("voice-dialog");
  await expect(d.getByRole("tab")).toHaveCount(2);
  await expect(page.getByTestId("voice-record")).toHaveCount(0); // no recorder before consent
  await page.getByTestId("voice-consent").click();
  await expect(page.getByTestId("voice-record")).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("#voiceDlg").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await d.getByRole("tab", { name: /Speak for me/ }).click();
  await expect(page.getByTestId("voice-say")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("cuti2u.voice.consent.v1"))).toBe("1");
});

test("listen: record with the microphone, stop, one upload, transcript shown and editable, then the explanation", async ({ page }) => {
  await prepare(page);
  let uploads = 0, explains = 0;
  await page.route("**/api/voice/transcribe", (r) => { uploads++; return r.fulfill(json({ text: "boss teh tarik satu tapau", empty: false, partial: false, duration_check: "ok", format: "webm" })); });
  await page.route("**/api/voice/explain", (r) => { explains++; return r.fulfill(json(EXPLAIN_OK)); });
  await openVoice(page);
  await page.getByTestId("voice-record").click();
  await expect(page.getByTestId("voice-stop")).toBeEnabled();
  await page.waitForTimeout(2200);
  await page.getByTestId("voice-stop").click();
  await expect(page.getByTestId("voice-transcript")).toHaveValue(/teh tarik/, { timeout: 20000 });
  await expect(page.getByTestId("voice-explanation")).toContainText("take away", { timeout: 20000 });
  await expect(page.getByTestId("voice-explanation")).toContainText("tapau");
  expect(uploads).toBe(1);
  expect(explains).toBe(1);
});

test("listen: transcription service down -> a clear message and Retry re-sends the same recording once per tap", async ({ page }) => {
  await prepare(page);
  let uploads = 0;
  await page.route("**/api/voice/transcribe", (r) => { uploads++; return r.fulfill(json({ detail: "This voice feature is temporarily unavailable. Please try again.", code: "asr_unavailable" }, 503)); });
  await openVoice(page);
  await page.getByTestId("voice-record").click();
  await expect(page.getByTestId("voice-stop")).toBeEnabled();
  await page.waitForTimeout(1800);
  await page.getByTestId("voice-stop").click();
  await expect(page.getByTestId("voice-retry")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("voice-dialog")).toContainText(/temporarily unavailable/i);
  expect(uploads).toBe(1);
  await page.getByTestId("voice-retry").click();
  await expect.poll(() => uploads).toBe(2);
});

test("listen: microphone blocked -> says how to allow it; nothing is uploaded", async ({ page }) => {
  await prepare(page);
  let uploads = 0;
  await page.route("**/api/voice/transcribe", (r) => { uploads++; return r.fulfill(json({})); });
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" })); });
  await openVoice(page);
  await page.getByTestId("voice-record").click();
  await expect(page.getByTestId("voice-dialog")).toContainText(/Microphone access was blocked/);
  expect(uploads).toBe(0);
});

test("speak for me: make it local -> confirm -> Show text and Play; audio is requested only on Play", async ({ page }) => {
  await prepare(page);
  let tts = 0;
  await page.route("**/api/voice/speak", (r) => r.fulfill(json(SPEAK_OK)));
  await page.route("**/api/voice/tts", (r) => { tts++; return r.fulfill({ status: 200, headers: { "content-type": "audio/mpeg" }, body: Buffer.alloc(800) }); });
  await openVoice(page);
  await page.getByTestId("voice-dialog").getByRole("tab", { name: /Speak for me/ }).click();
  await page.getByTestId("voice-say").fill("Two teh tarik, less sugar, takeaway");
  await page.getByTestId("voice-make").click();
  await expect(page.getByTestId("voice-malay")).toHaveValue("Dua teh tarik, kurang manis, bungkus.");
  expect(tts).toBe(0);
  await page.getByTestId("voice-confirm").click();
  await page.getByTestId("voice-show").click();
  await expect(page.getByTestId("voice-big")).toContainText("Dua teh tarik");
  expect(tts).toBe(0); // Show text never needs audio
  await page.getByTestId("voice-big-play").click();
  await expect.poll(() => tts).toBe(1);
});

test("speak for me: a mismatch locks Play and Show text until the text is edited; the service being down is said plainly", async ({ page }) => {
  await prepare(page);
  let calls = 0;
  await page.route("**/api/voice/speak", (r) => {
    calls++;
    if (calls === 1) return r.fulfill(json({ ...SPEAK_OK, malay: "Dua teh tarik, RM0.", check: { status: "mismatch", issues: [{ code: "added_price", sev: "mismatch", value: "RM0" }] } }));
    return r.fulfill(json({ detail: "This voice feature is temporarily unavailable. Please try again.", code: "speak_unavailable" }, 503));
  });
  await openVoice(page);
  await page.getByTestId("voice-dialog").getByRole("tab", { name: /Speak for me/ }).click();
  await page.getByTestId("voice-say").fill("Two teh tarik please");
  await page.getByTestId("voice-make").click();
  await expect(page.getByTestId("voice-speak-result")).toContainText(/adds a price you did not give/);
  await expect(page.getByTestId("voice-confirm")).toBeDisabled(); // locked: no Play, no Show text
  await expect(page.getByTestId("voice-show")).toHaveCount(0);
  await page.getByTestId("voice-malay").fill("Dua teh tarik.");
  await expect(page.getByTestId("voice-confirm")).toBeEnabled(); // re-checked in the browser after the edit, no model call
  await page.getByTestId("voice-confirm").click();
  await expect(page.getByTestId("voice-show")).toBeVisible();
  expect(calls).toBe(1);
  await page.getByTestId("voice-make").click();
  await expect(page.getByTestId("voice-dialog")).toContainText(/could not write this in Malay|temporarily unavailable/i);
});

test("chat mic: dictated text is added to the message box and never sent by itself; 44px target", async ({ page }) => {
  await prepare(page);
  let chats = 0;
  await page.route("**/api/chat", (r) => { chats++; return r.abort(); });
  await page.route("**/api/voice/transcribe", (r) => r.fulfill(json({ text: "halal food in Penang", empty: false, partial: false, duration_check: "ok", format: "webm" })));
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => localStorage.setItem("cuti2u.voice.consent.v1", "1"));
  await page.goto("/");
  const mic = page.getByTestId("dictate");
  const box = await mic.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(43.5);
  await mic.click();
  await expect(mic).toHaveAttribute("data-state", /rec/, { timeout: 10000 });
  await page.waitForTimeout(1800);
  await mic.click();
  await expect(page.getByTestId("composer")).toHaveValue(/halal food in Penang/, { timeout: 20000 });
  expect(chats).toBe(0);
});

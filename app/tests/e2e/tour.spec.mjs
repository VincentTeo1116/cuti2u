// Virtual tour guide (R43): open from the composer, camera -> Snap -> tap to focus -> Identify -> our place card (Save, Maps, Ask more);
// "Which one is it?" and "Is this ...?"; camera blocked -> upload instead; the service down. The identify call is stubbed (no ILMU cost).
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { prepare } from "./helpers.mjs";
import { createRequire } from "node:module";
const sharp = createRequire(import.meta.url)("sharp");

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["camera"] });
const json = (body, status = 200) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const PLACE = (id, name) => ({ type: "attraction", id, name, city: "Kuala Lumpur", region: "KUL", lat: 3.1488, lng: 101.6955, categories: ["heritage", "religious"], description: "The city's oldest mosque, where the Klang and Gombak rivers meet.", history: "Built in 1909.", fee_myr: [0, 0], hours: "8:30-12:30, 14:30-16:00", transit: "Masjid Jamek LRT (LRT, 100 m)", etiquette: "Cover arms and legs.", dist_km: 0.3, confidence: "high" });
const JAMEK = PLACE("att-kul-029", "Jamek Mosque (Masjid Jamek)"), SSAB = PLACE("att-kul-006", "Sultan Abdul Samad Building & Merdeka Square");
const NEAR = [{ ...PLACE("att-kul-022", "National Textile Museum"), walk_m: 230, walk_min: 3 }, { ...PLACE("att-kul-006", "Sultan Abdul Samad Building & Merdeka Square"), walk_m: 480, walk_min: 6 }];
const PHOTO = path.resolve("public/images/places/att-kul-029-1.webp");

async function open(page, w = 375) {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto("/");
  await page.getByTestId("tour").click();
  await expect(page.getByTestId("tour-dialog")).toBeVisible();
}
async function snapAndIdentify(page) {
  await page.getByTestId("tour-open").click();
  await expect(page.locator("#tourVideo")).toBeVisible();
  await expect.poll(() => page.locator("#tourVideo").evaluate((v) => v.videoWidth)).toBeGreaterThan(0);
  await page.getByTestId("tour-snap").click();
  await expect(page.getByTestId("tour-photo")).toBeVisible();
  await page.getByTestId("tour-identify").click();
}

test("snap -> identify -> our card with Save, Maps and Ask more; one upload; the camera is off after the snap; axe at 320px", async ({ page }) => {
  await prepare(page);
  let uploads = 0, body = null, chats = 0;
  await page.route("**/api/tour/identify", async (r) => { uploads++; body = r.request().postDataBuffer(); return r.fulfill(json({ status: "match", places: [JAMEK], guess: null, located: false })); });
  await page.route("**/api/chat", (r) => { chats++; return r.abort(); });
  await open(page, 320);
  await expect(page.getByTestId("tour-loc")).toContainText(/Turn on location/);
  const axe = await new AxeBuilder({ page }).include("#tourDlg").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await snapAndIdentify(page);
  const res = page.getByTestId("tour-result");
  await expect(res).toHaveAttribute("data-status", "match");
  await expect(res.getByRole("heading", { name: "This looks like Jamek Mosque (Masjid Jamek)" })).toBeVisible();
  await expect(res).toContainText("oldest mosque");
  await expect(res.getByTestId("save-place")).toBeVisible();
  await expect(res.getByTestId("map-link")).toHaveAttribute("href", /google\.com\/maps/);
  expect(uploads).toBe(1);
  expect(body.includes(Buffer.from("image/jpeg"))).toBe(true); // the browser sends a JPEG it made itself
  expect(await page.evaluate(() => document.querySelector("#tourVideo"))).toBeNull(); // camera view gone after the snap
  const axe2 = await new AxeBuilder({ page }).include("#tourDlg").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe2.violations.map((v) => v.id)).toEqual([]);
  await page.getByTestId("tour-ask").click();
  await expect(page.getByTestId("tour-dialog")).toBeHidden();
  await expect.poll(() => chats).toBe(1); // "Ask more" continues in the chat
});

test("tapping the photo marks the area to focus on; the upload is then a square crop", async ({ page }) => {
  await prepare(page);
  let size = null;
  await page.route("**/api/tour/identify", async (r) => {
    const buf = r.request().postDataBuffer(), i = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
    const meta = await sharp(buf.subarray(i)).metadata(); size = [meta.width, meta.height];
    return r.fulfill(json({ status: "match", places: [JAMEK], guess: null, located: false }));
  });
  await open(page);
  await page.getByTestId("tour-open").click();
  await expect.poll(() => page.locator("#tourVideo").evaluate((v) => v.videoWidth)).toBeGreaterThan(0);
  await page.getByTestId("tour-snap").click();
  await page.getByTestId("tour-photo").click({ position: { x: 40, y: 30 } });
  await expect(page.getByTestId("tour-dialog")).toContainText("marked area");
  await page.getByTestId("tour-identify").click();
  await expect(page.getByTestId("tour-result")).toBeVisible();
  expect(size[0]).toBe(size[1]);
});

test("two possible places: Which one is it? -> the chosen card; one reading: Is this ...? -> No shows the tips", async ({ page }) => {
  await prepare(page);
  let call = 0;
  await page.route("**/api/tour/identify", (r) => { call++; return r.fulfill(json(call === 1 ? { status: "choose", places: [SSAB, JAMEK], guess: null, located: true } : { status: "confirm", places: [JAMEK], guess: { place: "Jamek Mosque", text_seen: null, description: "A mosque." }, located: true })); });
  await open(page);
  await snapAndIdentify(page);
  await expect(page.getByTestId("tour-result")).toContainText("Which one is it?");
  await page.getByTestId("tour-option").nth(1).click();
  await expect(page.getByTestId("tour-result").getByRole("heading", { name: "This looks like Jamek Mosque (Masjid Jamek)" })).toBeVisible();
  await page.getByTestId("tour-again").click();
  await expect.poll(() => page.locator("#tourVideo").evaluate((v) => v.videoWidth)).toBeGreaterThan(0);
  await page.getByTestId("tour-snap").click();
  await page.getByTestId("tour-identify").click();
  await expect(page.getByTestId("tour-result")).toContainText("Is this Jamek Mosque (Masjid Jamek)?");
  await page.getByTestId("tour-no").click();
  await expect(page.getByTestId("tour-result")).toHaveAttribute("data-status", "unknown");
  await expect(page.getByTestId("tour-guess")).toContainText("AI guess, not checked");
});

test("camera blocked: a clear message, and Upload a photo still works", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" })); });
  await page.route("**/api/tour/identify", (r) => r.fulfill(json({ status: "match", places: [JAMEK], guess: null, located: false })));
  await open(page);
  await page.getByTestId("tour-open").click();
  await expect(page.getByTestId("tour-dialog")).toContainText(/Camera access was blocked/);
  await page.getByTestId("tour-file").setInputFiles(PHOTO);
  await expect(page.getByTestId("tour-photo")).toBeVisible();
  await page.getByTestId("tour-identify").click();
  await expect(page.getByTestId("tour-result")).toHaveAttribute("data-status", "match");
});

test("service down: the message says so, Try again sends the same photo once more; closing turns everything off", async ({ page }) => {
  await prepare(page);
  let calls = 0;
  await page.route("**/api/tour/identify", (r) => { calls++; return r.fulfill(json({ detail: "x", code: "tour_unavailable" }, 503)); });
  await open(page);
  await snapAndIdentify(page);
  await expect(page.getByTestId("tour-error")).toContainText(/temporarily unavailable/);
  await page.getByTestId("tour-retry").click();
  await expect.poll(() => calls).toBe(2);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tour-dialog")).toBeHidden();
});

test("Malay: the dialog is translated", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: "ms", setup: "skipped" })));
  await open(page);
  await expect(page.getByTestId("tour-dialog")).toContainText("Pemandu pelancong maya");
  await expect(page.getByTestId("tour-open")).toContainText("Buka kamera");
});

test("after a match: places a short walk away open their own card, and Plan a short walk continues in the chat", async ({ page }) => {
  await prepare(page);
  let chat = null;
  await page.route("**/api/tour/identify", (r) => r.fulfill(json({ status: "match", places: [{ ...JAMEK, nearby: NEAR }], guess: null, located: true })));
  await page.route("**/api/chat", (r) => { chat = r.request().postData(); return r.abort(); });
  await open(page, 320);
  await page.getByTestId("tour-file").setInputFiles(PHOTO);
  await page.getByTestId("tour-identify").click();
  const near = page.getByTestId("tour-nearby");
  await expect(near).toContainText("Also within walking distance");
  const items = near.getByTestId("tour-nearby-item");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("3 min walk");
  await expect(items.first()).toHaveAttribute("aria-expanded", "false");
  await items.first().click();
  await expect(items.first()).toHaveAttribute("aria-expanded", "true");
  await expect(near.getByRole("article")).toHaveCount(1);
  const axe = await new AxeBuilder({ page }).include("#tourDlg").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await items.first().click();
  await expect(near.getByRole("article")).toHaveCount(0);
  await near.getByTestId("tour-walk").click();
  await expect(page.getByTestId("tour-dialog")).toBeHidden();
  await expect.poll(() => chat).toContain("Plan a short walk from here to National Textile Museum, Sultan Abdul Samad Building");
});

test("no listed places nearby: no walking section", async ({ page }) => {
  await prepare(page);
  await page.route("**/api/tour/identify", (r) => r.fulfill(json({ status: "match", places: [{ ...JAMEK, nearby: [] }], guess: null, located: true })));
  await open(page);
  await page.getByTestId("tour-file").setInputFiles(PHOTO);
  await page.getByTestId("tour-identify").click();
  await expect(page.getByTestId("tour-result")).toBeVisible();
  await expect(page.getByTestId("tour-nearby")).toHaveCount(0);
});

// Audio: playback is faked (play() resolves, "ended" fires shortly after) so the test needs no sound device and no real audio.
const fakeAudio = () => {
  window.__played = [];
  HTMLMediaElement.prototype.play = function () { window.__played.push(this.src); clearTimeout(this.__t); this.__t = setTimeout(() => this.dispatchEvent(new Event("ended")), 300); return Promise.resolve(); };
  HTMLMediaElement.prototype.pause = function () { clearTimeout(this.__t); };
};
const MP3 = { status: 200, headers: { "content-type": "audio/mpeg" }, body: Buffer.from([0xff, 0xfb, 0x90, 0x00, ...new Array(400).fill(0)]) };

test("Listen reads our text aloud part by part; Pause and Resume; it stops when the dialog closes", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(fakeAudio);
  const asked = [];
  await page.route("**/api/tour/identify", (r) => r.fulfill(json({ status: "match", places: [JAMEK], guess: null, located: true })));
  await page.route("**/api/tour/narrate", (r) => { const b = JSON.parse(r.request().postData()); asked.push(b); return r.fulfill({ ...MP3, headers: { ...MP3.headers, "x-parts": "2" } }); });
  await open(page, 320);
  await page.getByTestId("tour-file").setInputFiles(PHOTO);
  await page.getByTestId("tour-identify").click();
  const listen = page.getByTestId("tour-listen");
  await expect(listen).toHaveText("Listen");
  await listen.click();
  await expect(listen).toHaveText("Pause");
  await expect(page.getByTestId("tour-listen-status")).toHaveText("Part 1 of 2");
  expect(asked[0]).toEqual({ id: "att-kul-029", lang: "en", part: 0 }); // only the place id goes up, never text
  await expect(page.getByTestId("tour-listen-status")).toHaveText("Part 2 of 2");
  await listen.click();
  await expect(listen).toHaveText("Resume");
  await listen.click();
  await expect(listen).toHaveText("Listen again");
  expect(asked.map((a) => a.part)).toEqual([0, 1]);
  const axe = await new AxeBuilder({ page }).include("#tourDlg").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await listen.click(); // replay comes from memory: no new request
  await expect(listen).toHaveText("Pause");
  expect(asked.length).toBe(2);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tour-dialog")).toBeHidden();
  expect(await page.evaluate(() => [...document.querySelectorAll("audio")].length)).toBe(0);
});

test("Listen with the voice down: a clear message, the text stays, and the next tap tries again", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(fakeAudio);
  let calls = 0;
  await page.route("**/api/tour/identify", (r) => r.fulfill(json({ status: "match", places: [JAMEK], guess: null, located: true })));
  await page.route("**/api/tour/narrate", (r) => { calls++; return calls === 1 ? r.fulfill(json({ detail: "x", code: "narrate_unavailable" }, 503)) : r.fulfill({ ...MP3, headers: { ...MP3.headers, "x-parts": "1" } }); });
  await open(page);
  await page.getByTestId("tour-file").setInputFiles(PHOTO);
  await page.getByTestId("tour-identify").click();
  await page.getByTestId("tour-listen").click();
  await expect(page.getByTestId("tour-listen-status")).toContainText("not available right now");
  await expect(page.getByTestId("tour-result")).toContainText("oldest mosque");
  await page.getByTestId("tour-listen").click();
  await expect(page.getByTestId("tour-listen")).toHaveText("Pause");
  expect(calls).toBe(2);
});

test("Chinese: Listen asks for the Chinese reading", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(fakeAudio);
  await page.addInitScript(() => localStorage.setItem("cuti2u.profile.v1", JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang: "zh", setup: "skipped" })));
  let lang = null;
  await page.route("**/api/tour/identify", (r) => r.fulfill(json({ status: "match", places: [JAMEK], guess: null, located: true })));
  await page.route("**/api/tour/narrate", (r) => { lang = JSON.parse(r.request().postData()).lang; return r.fulfill({ ...MP3, headers: { ...MP3.headers, "x-parts": "1" } }); });
  await open(page);
  await page.getByTestId("tour-file").setInputFiles(PHOTO);
  await page.getByTestId("tour-identify").click();
  await expect(page.getByTestId("tour-listen")).toHaveText("收听");
  await page.getByTestId("tour-listen").click();
  await expect.poll(() => lang).toBe("zh");
});

// Pre-deployment security spot-checks that run in a real browser.
import { test, expect } from "@playwright/test";
import { prepare, mockChat, send } from "./helpers.mjs";

test("no console errors or CSP violations through a full flow (page, chat, details, share, location popover)", async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ["geolocation"], geolocation: { latitude: 3.1478, longitude: 101.6953, accuracy: 30 } });
  const page = await ctx.newPage();
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.type() + ": " + m.text()); });
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  await prepare(page);
  await mockChat(page);
  await page.goto("/");
  await send(page, "hello");
  await expect(page.getByTestId("bot-text")).toContainText("great");
  await page.getByTestId("pipeline-toggle").click();
  await page.getByTestId("share").click();
  await page.getByTestId("share-link").click();
  await expect(page.getByTestId("share-url")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("location").click();
  await expect(page.locator("#locPanel")).toContainText("Nearest in our data");
  await page.getByTestId("mode").click();
  expect(problems, "console problems").toEqual([]);
  await ctx.close();
});

test("a hostile shared conversation cannot run script or inject elements", async ({ page, context }) => {
  await prepare(page);
  const evil = [{ role: "user", content: "<img src=x onerror=window.__pwn=1>" }, { role: "assistant", content: "<script>window.__pwn=2</script><svg onload=window.__pwn=3> **bold** [x](javascript:window.__pwn=4)" }];
  const res = await page.request.post("/api/share", { headers: { "content-type": "application/json", "x-test-ip": "10.55.5.5" }, data: { title: "<b>t</b>", messages: evil } });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  await page.goto("/s/" + id);
  await expect(page.locator("#thread")).toContainText("bold");
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  await expect(page.locator("#thread img, #thread script, #thread svg, #thread a")).toHaveCount(0);
  await expect(page.locator("#title")).toHaveText("<b>t</b>"); // shown as text, not parsed
});

test("security headers on page and API responses", async ({ request }) => {
  for (const path of ["/", "/api/health", "/missing"]) {
    const r = await request.get(path);
    const h = r.headers();
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["referrer-policy"], path).toBe("no-referrer");
  }
  const page = await request.get("/");
  const csp = page.headers()["content-security-policy"] || "";
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain("unsafe-inline");
  expect(csp).toContain("frame-ancestors 'none'");
});

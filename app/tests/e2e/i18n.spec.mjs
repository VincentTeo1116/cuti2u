// UI languages (R31): Malay and Chinese screens, no overflow at 320/1440 px, axe, runtime language switch, and the standalone pages.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepare, mockChat, send, signedInUi, openProfile } from "./helpers.mjs";

const profile = (lang) => JSON.stringify({ halal: false, vegetarian: false, allergens: [], lang, setup: "skipped" });
const T = {
  ms: { html: "ms", newChat: "Sembang baharu", profBtn: "Pemperibadian", placeholder: "Tanya tentang percutian atau makanan di Malaysia…", profTitle: "Tetapan", maps: "Buka dalam Maps", halal: "Milik Muslim", strip: /langkah selesai/ },
  zh: { html: "zh-Hans", newChat: "新对话", profBtn: "个性化设置", placeholder: "询问马来西亚的行程或美食…", profTitle: "设置", maps: "在 Maps 中打开", halal: "穆斯林经营", strip: /个步骤/ },
};
const WIDE = [[320, 640], [1440, 900]];

async function open(browser, lang, [w, h]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  if (lang) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), ["cuti2u.profile.v1", profile(lang)]);
  const page = await ctx.newPage();
  await prepare(page);
  await signedInUi(page);
  await mockChat(page);
  await page.goto("/");
  return { ctx, page };
}
const overflow = (page) => page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, log: document.querySelector("#log").scrollWidth - document.querySelector("#log").clientWidth }));
const axe = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => v.id + ": " + v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")), label + ": axe").toEqual([]);
};

for (const lang of ["ms", "zh"]) {
  const x = T[lang];
  for (const size of WIDE) {
    test(`${lang} at ${size[0]}px: controls are translated, nothing overflows, axe is clean`, async ({ browser }) => {
      const { ctx, page } = await open(browser, lang, size);
      await expect(page.locator("html")).toHaveAttribute("lang", x.html);
      await expect(page.getByTestId("composer")).toHaveAttribute("placeholder", x.placeholder);
      if (size[0] > 600) { // the sidebar is a closed drawer on a phone
        await expect(page.getByTestId("new-chat")).toHaveAttribute("aria-label", x.newChat);
        await expect(page.getByTestId("new-chat")).toContainText(x.newChat);
        await expect(page.locator("#profBtn")).toHaveAttribute("aria-label", new RegExp(x.profBtn));
      }
      expect((await overflow(page)).doc, "empty chat overflows").toBeLessThanOrEqual(0);
      await axe(page, lang + " empty chat");

      await send(page, "halal lunch in Melaka");
      await expect(page.getByTestId("bot-text")).toContainText("great places"); // the answer text is never translated
      await expect(page.locator(".card a", { hasText: x.maps }).first()).toBeVisible();
      await expect(page.locator(".card .badge", { hasText: x.halal })).toBeVisible();
      await expect(page.getByTestId("pipeline-toggle")).toContainText(x.strip);
      await page.getByTestId("pipeline-toggle").click();
      const o = await overflow(page);
      expect(o.doc, "chat overflows").toBeLessThanOrEqual(0);
      expect(o.log, "log overflows").toBeLessThanOrEqual(0);
      await axe(page, lang + " chat with pipeline");

      await openProfile(page);
      await expect(page.locator("#profTitle")).toHaveText(x.profTitle);
      await expect(page.locator("#prof")).toBeVisible();
      expect((await overflow(page)).doc, "profile dialog overflows").toBeLessThanOrEqual(0);
      await axe(page, lang + " profile dialog");
      await ctx.close();
    });
  }
}

test("switching the language at runtime re-translates the sidebar, the cards and the status line, but not the answer", async ({ browser }) => {
  const { ctx, page } = await open(browser, null, [1440, 900]);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await send(page, "halal lunch in Melaka");
  await expect(page.getByTestId("bot-text")).toContainText("great places");
  await expect(page.getByTestId("new-chat")).toHaveAttribute("aria-label", "New chat");
  await expect(page.getByTestId("new-chat")).toContainText("New chat");
  await expect(page.locator(".card a", { hasText: "Open in Maps" }).first()).toBeVisible();
  await expect(page.getByTestId("pipeline-toggle")).toContainText("Completed 4 steps");
  const answer = await page.getByTestId("bot-text").innerHTML();

  await page.evaluate(() => import("/i18n.js").then((m) => m.setLang("zh")));
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  await expect(page.getByTestId("new-chat")).toHaveAttribute("aria-label", "新对话");
  await expect(page.getByTestId("new-chat")).toContainText("新对话");
  await expect(page.getByTestId("composer")).toHaveAttribute("placeholder", T.zh.placeholder);
  await expect(page.getByTestId("mode")).toContainText("自动");
  await expect(page.getByTestId("chat-item").first().locator("small")).toHaveText("1 条消息");
  await expect(page.locator(".card a", { hasText: "在 Maps 中打开" }).first()).toBeVisible();
  await expect(page.locator(".card .badge", { hasText: "穆斯林经营" })).toBeVisible();
  await expect(page.getByTestId("pipeline-toggle")).toContainText("完成 4 个步骤");
  await expect(page.getByTestId("copy")).toContainText("复制");
  expect(await page.getByTestId("bot-text").innerHTML(), "answer text must stay as received").toBe(answer);
  await expect(page).toHaveTitle("cuti2u · 马来西亚旅行与美食规划");

  await page.evaluate(() => import("/i18n.js").then((m) => m.setLang("ms")));
  await expect(page.getByTestId("new-chat")).toHaveAttribute("aria-label", "Sembang baharu");
  await expect(page.getByTestId("new-chat")).toContainText("Sembang baharu");
  await expect(page.getByTestId("pipeline-toggle")).toContainText("4 langkah selesai");
  await page.getByTestId("mode").click();
  await expect(page.getByTestId("mode-food")).toContainText("Makanan");

  await page.evaluate(() => import("/i18n.js").then((m) => m.setLang("en")));
  await expect(page.getByTestId("new-chat")).toHaveAttribute("aria-label", "New chat");
  await expect(page.getByTestId("new-chat")).toContainText("New chat");
  await expect(page.locator(".card a", { hasText: "Open in Maps" }).first()).toBeVisible();
  await ctx.close();
});

test("an empty chat redraws its hero in the new language", async ({ browser }) => {
  const { ctx, page } = await open(browser, null, [1440, 900]);
  await expect(page.locator(".hero h2")).toHaveText("Where to in Malaysia?");
  await page.evaluate(() => import("/i18n.js").then((m) => m.setLang("ms")));
  await expect(page.locator(".hero h2")).toHaveText("Ke mana di Malaysia?");
  await expect(page.getByTestId("sample").first()).toContainText("3-day heritage trip in Penang"); // sample questions are examples, not UI
  await ctx.close();
});

test("shared conversation and 404 pages show the saved language", async ({ browser }) => {
  const { ctx, page } = await open(browser, "zh", [1440, 900]);
  await send(page, "share me");
  await expect(page.getByTestId("bot-text")).toContainText("great places");
  await page.getByTestId("share").click();
  await page.getByTestId("share-link").click();
  const url = await page.getByTestId("share-url").inputValue();
  const p2 = await ctx.newPage();
  await prepare(p2);
  await p2.goto(new URL(url).pathname);
  await expect(p2.locator("html")).toHaveAttribute("lang", "zh-Hans");
  await expect(p2.locator(".notice-bar")).toContainText("由 cuti2u 用户分享");
  await expect(p2.locator("a.btn.primary")).toHaveText("规划您自己的行程");
  await expect(p2.locator("#meta")).toContainText("分享于");
  await expect(p2.locator("#thread")).toContainText("great places");
  await axe(p2, "share page zh");

  await p2.goto("/s/Zz9Zz9Zz9Z");
  await expect(p2.locator("#title")).toHaveText("链接无法使用");
  await expect(p2.locator("#err")).toContainText("此分享链接不存在或已过期");

  await p2.goto("/t/zzzzzzzzzz");
  await expect(p2.locator("#title")).toHaveText("链接无法使用");
  await expect(p2.locator(".notice-bar")).toContainText("这是一个分享的行程");

  const bad = await p2.goto("/s/doesnotexist");
  expect(bad.status()).toBe(404);
  await expect(p2.locator("h1")).toHaveText("找不到该页面");
  await expect(p2.locator("a.btn.primary")).toHaveText("规划行程或寻找美食");
  await expect(p2).toHaveTitle("找不到页面 · cuti2u");
  await axe(p2, "404 zh");
  await ctx.close();
});

test("the 404 page is in Malay when Malay is saved, and English by default", async ({ browser }) => {
  const { ctx, page } = await open(browser, "ms", [320, 640]);
  await page.goto("/nope-nothing-here");
  await expect(page.locator("h1")).toHaveText("Kami tidak menjumpai halaman itu");
  expect((await overflow2(page)), "404 overflows at 320px").toBeLessThanOrEqual(0);
  await ctx.close();
  const en = await browser.newContext();
  const p = await en.newPage();
  await p.goto("/nope-nothing-here");
  await expect(p.locator("h1")).toHaveText("We couldn't find that page");
  await en.close();
});
const overflow2 = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

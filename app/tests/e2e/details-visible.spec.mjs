// Bug report: "when I click show more on the pipeline, nothing changes". Hypothesis: with a real (long) answer the
// details open below the fold, so the click looks like a no-op. This test fails if the opened details are not on screen.
import { test, expect } from "@playwright/test";
import { prepare, fakeAnswer, send } from "./helpers.mjs";

test("opening pipeline details brings them into view after a long answer", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await prepare(page);
  const long = Array.from({ length: 30 }, (_, i) => `- Place number ${i + 1} with a reasonably long description so the answer fills the screen`).join("\n");
  await page.route("**/api/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: fakeAnswer(long) }));
  await page.goto("/");
  await send(page, "long answer please");
  await expect(page.getByTestId("send")).toBeVisible();
  await page.getByTestId("pipeline-toggle").scrollIntoViewIfNeeded();
  await page.getByTestId("pipeline-toggle").click();
  const details = page.getByTestId("pipeline-details");
  await expect(details).toBeVisible();
  // is the top of the details panel inside the visible log area?
  const inView = await page.evaluate(() => {
    const log = document.querySelector("#log").getBoundingClientRect();
    const d = document.querySelector("[data-testid=pipeline-details]").getBoundingClientRect();
    return d.top >= log.top && d.top < log.bottom - 40;
  });
  expect(inView, "details opened but are off-screen (looks like nothing happened)").toBe(true);
  await ctx.close();
});

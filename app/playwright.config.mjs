import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120000,
  expect: { timeout: 15000 },
  workers: 1,               // one at a time: the local rate limiter is per IP
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: process.env.BASE || "http://127.0.0.1:8787", browserName: "chromium", trace: "off", acceptDownloads: false },
});

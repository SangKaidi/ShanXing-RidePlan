import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1366, height: 850 },
    channel: process.env.BROWSER_CHANNEL || "msedge",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node server/index.ts",
    url: "http://127.0.0.1:4173/api/config",
    reuseExistingServer: true,
    timeout: 25000,
  },
});

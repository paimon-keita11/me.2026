import {defineConfig, devices} from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  retries: 0,
  timeout: 45000,
  use: {
    ...devices["Desktop Chrome"],
    channel: process.env.BROWSER_CHANNEL || undefined,
    baseURL: process.env.TEST_BASE_URL || "http://localhost:3000",
    trace: "retain-on-failure",
  },
});

import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests: the keyboard-only flow and an axe accessibility scan
 * (the brief: "A keyboard test and an axe scan that run in CI on every pull request").
 *
 * They run against the dev server with mock data, so CI needs no API keys
 * and uses none of our API quota. (Mocks are allowed in development only,
 * see src/lib/mockMode.ts.)
 *
 * Run locally: npm run test:e2e
 * On Windows without Playwright's own browser: set PW_CHANNEL=msedge to use Edge.
 */

const PORT = 3200;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "phone",
      use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL },
    },
  ],
  webServer: {
    command: `npx next dev --turbopack -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      FLIGHT_API_MOCK: "1",
      MAPBOX_MOCK: "1",
      WEATHER_MOCK: "1",
    },
  },
});

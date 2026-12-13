import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);

/**
 * End-to-end tests run against a production build backed by a dedicated embedded database
 * (.data/e2e), migrated and seeded on start. See docs/TESTING_STRATEGY.md.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: {
    command: `npm run db:setup && npm run e2e:fixtures && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/v1/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      DATABASE_URL: "pglite://./.data/e2e",
      ALLOW_EMBEDDED_DATABASE: "true",
      LOG_LEVEL: "warn",
      RATE_LIMIT_EVALUATE_PER_MINUTE: "10000",
      RATE_LIMIT_SEARCH_PER_MINUTE: "10000",
    },
  },
});

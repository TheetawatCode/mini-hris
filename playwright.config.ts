import { defineConfig, devices } from "@playwright/test";
import { e2eDatabaseUrl } from "./e2e/database-url";

const PORT = 3100;
// The same build with DEMO_MODE off, for the email/password form that demo mode hides.
const FORM_PORT = 3101;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // The specs share one seeded database, so they run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, locale: "th-TH", timezoneId: "Asia/Bangkok", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", testIgnore: "login-form.spec.ts", use: { ...devices["Desktop Chrome"] } },
    {
      name: "login-form",
      testMatch: "login-form.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${FORM_PORT}` },
    },
  ],
  // Needs `pnpm build` first. E2E_FAULTS is refused on Vercel (src/server/env.ts), never set there.
  webServer: [
    {
      command: `pnpm start -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer: false,
      env: { DATABASE_URL: e2eDatabaseUrl(), DEMO_MODE: "true", DEMO_TODAY: "2026-12-15", E2E_FAULTS: "true" },
    },
    {
      command: `pnpm start -p ${FORM_PORT}`,
      url: `http://localhost:${FORM_PORT}/login`,
      reuseExistingServer: false,
      env: { DATABASE_URL: e2eDatabaseUrl(), DEMO_MODE: "false" },
    },
  ],
});

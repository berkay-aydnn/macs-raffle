import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Use an already installed Chromium instead of downloading Playwright's own.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'tr-TR' } }],
  // Serves the built web app and API against a throwaway database, so run `npm run build` first.
  webServer: {
    command: `npx tsx tests/e2e/server.ts ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    timeout: 60_000,
  },
});

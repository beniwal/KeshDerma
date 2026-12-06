import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3100'

export default defineConfig({
  testDir: 'tests/e2e',
  // Kept out of test-results/: Tailwind must never scan failure snapshots (see globals.css).
  outputDir: '.tmp/test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  // One worker: specs share one local database and the owner's two-factor enrolment.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'pnpm dev --port 3100',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
        // Email off, so tests never send real mail, even with settings saved in Admin → Settings →
        // Email (Next keeps variables already in the environment, even empty ones, over .env.local).
        env: { SMTP_HOST: '', DISABLE_EMAIL: '1' },
      },
})

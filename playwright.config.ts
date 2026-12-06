import { defineConfig } from '@playwright/test'

/**
 * Playwright E2E configuration (Issue #15).
 *
 * - `desktop` project: 1440×900, runs every spec except mobile.
 * - `mobile` project: 375×812, runs only `mobile.spec.ts`.
 * - `webServer` starts the Vite dev server automatically.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['html', { open: 'never' }]],
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 } },
      testIgnore: /mobile\.spec/,
    },
    {
      name: 'mobile',
      use: { viewport: { width: 375, height: 812 } },
      testMatch: /mobile\.spec/,
    },
  ],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    port: 5173,
    timeout: 60_000,
    reuseExistingServer: !process.env.CI,
  },
})

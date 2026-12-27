import { defineConfig } from '@playwright/test'

/**
 * Playwright E2E configuration (Issues #15, #26, #33).
 *
 * - `desktop` project: 1440×900, runs every spec except mobile.
 * - `mobile` project: 375×812, runs only `mobile.spec.ts`.
 * - `webServer` starts two servers:
 *   1. Firebase Emulators: Auth (9099), Firestore (8080), Storage (9199) via `npm run emulators`;
 *   2. Vite in `e2e` mode on its own address 127.0.0.1:5174, so it reads `.env.e2e` and talks
 *      only to the emulators. It is never shared with a dev server on 5173, which
 *      may use the real Firebase project from `.env.local`.
 * - `globalSetup` checks all three emulators are local and serve the demo project; it deletes nothing.
 */
const E2E_HOST = '127.0.0.1'
const E2E_PORT = 5174

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['html', { open: 'never' }]],
  timeout: 60_000,
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://${E2E_HOST}:${E2E_PORT}`,
    // Retries are off, so a failed test must leave its trace on the first run (Issue #81).
    trace: 'retain-on-failure',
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
  webServer: [
    {
      command: 'npm run emulators',
      url: 'http://127.0.0.1:9099',
      timeout: 120_000,
      // Locally an emulator you already started is reused; it only holds demo data.
      reuseExistingServer: !process.env.CI,
    },
    {
      // An explicit IPv4 host, like the emulator's: for "localhost" Vite listens only on
      // [::1] on Windows, where a 127.0.0.1 connection waits ~2 s before it is refused.
      command: `npx vite --mode e2e --host ${E2E_HOST} --port ${E2E_PORT} --strictPort`,
      url: `http://${E2E_HOST}:${E2E_PORT}`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
})

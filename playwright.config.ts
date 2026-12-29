import { defineConfig } from '@playwright/test'

/**
 * Playwright E2E configuration (Issues #15, #26, #33).
 *
 * - `desktop` project: 1440×900, runs every spec except mobile.
 * - `mobile` project: 375×812, runs only `mobile.spec.ts`.
 * - Both run in Chromium; `firefox*` and `webkit*` repeat them in the other
 *   two engines (Issue #83).
 * - `webServer` starts two servers:
 *   1. Firebase Emulators: Auth (9099), Firestore (8080), Storage (9199) via `npm run emulators`;
 *   2. Vite in `e2e` mode on its own address 127.0.0.1:5174, so it reads `.env.e2e` and talks
 *      only to the emulators. It is never shared with a dev server on 5173, which has other
 *      settings: no Firebase, or the emulators chosen in `.env.local` or `.env.emulators`.
 * - `globalSetup` checks all three emulators are local and serve the demo project; it deletes nothing.
 */
const E2E_HOST = '127.0.0.1'
const E2E_PORT = 5174

/** The two viewports in one browser engine. */
const engineProjects = (browserName: 'chromium' | 'firefox' | 'webkit', prefix = '') => [
  {
    name: `${prefix}desktop`,
    use: { browserName, viewport: { width: 1440, height: 900 } },
    testIgnore: /mobile\.spec/,
  },
  {
    name: `${prefix}mobile`,
    use: { browserName, viewport: { width: 375, height: 812 } },
    testMatch: /mobile\.spec/,
  },
]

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
    ...engineProjects('chromium'),
    ...engineProjects('firefox', 'firefox-'),
    ...engineProjects('webkit', 'webkit-'),
  ],
  webServer: [
    {
      command: 'npm run emulators',
      url: 'http://127.0.0.1:9099',
      timeout: 120_000,
      // Lets the Firebase CLI stop its Java processes. Killed at once, it left the Firestore
      // emulator running on port 8080, and the next run could not start (Issue #83).
      gracefulShutdown: { signal: 'SIGINT', timeout: 20_000 },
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

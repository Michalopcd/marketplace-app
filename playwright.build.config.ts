import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

/**
 * The same E2E tests on the built app (Issue #84): `npm run test:e2e:build`. The dev server does
 * not show what bundling, code splitting and Hosting change. The app is built for the emulators
 * and served by the local Hosting emulator with the rewrites and headers of
 * firebase.production.json. Nothing reaches the cloud, and dist/ is not touched.
 */
// Read by e2e/appCode.ts; Playwright loads this file in every worker too.
process.env.E2E_BUILD = '1'

const [emulators, devServer] = base.webServer as [object, { url: string }]

export default defineConfig({
  ...base,
  webServer: [
    emulators,
    {
      command:
        'node scripts/build-e2e.mjs && npx firebase emulators:start --only hosting --project demo-now-marketplace --config .e2e-build/firebase.json',
      url: devServer.url,
      timeout: 120_000,
      gracefulShutdown: { signal: 'SIGINT', timeout: 20_000 },
      reuseExistingServer: false,
    },
  ] as typeof base.webServer,
})

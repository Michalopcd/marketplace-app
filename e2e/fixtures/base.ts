import { expect, test as base, type BrowserContext } from '@playwright/test'

/** Google's hosts behind Firebase Auth, Firestore, Storage and Hosting. */
const CLOUD_HOST = /(^|\.)(googleapis\.com|firebaseio\.com|firebaseapp\.com|firebasestorage\.app|web\.app)$/

/**
 * Base `test` for every E2E spec (Issue #26).
 *
 * Every test fails if any page asks a real Firebase host for anything (Issue #84). The app
 * already refuses the real project outside a production build (firebaseConfig.ts); this
 * shows it if that ever stops being true. It only watches: `route` would turn off the
 * browser's HTTP cache and change what the tests measure.
 */
export const test = base.extend<{ noCloudRequests: void }>({
  noCloudRequests: [
    async ({ browser }, use) => {
      const cloudHosts: string[] = []
      const watch = (context: BrowserContext) => {
        context.on('request', (request) => {
          const { hostname } = new URL(request.url())
          if (CLOUD_HOST.test(hostname)) cloudHosts.push(hostname)
        })
      }
      browser.on('context', watch)
      await use()
      browser.off('context', watch)
      expect(cloudHosts, 'requests to the real Firebase').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

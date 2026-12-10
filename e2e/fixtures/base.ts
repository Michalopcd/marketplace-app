import { test as base, expect } from '@playwright/test'

/**
 * Base `test` for every E2E spec (Issue #26).
 *
 * index.html loads the Google Fonts stylesheet as a render-blocking <link>: until
 * it arrives, module scripts wait and `domcontentloaded` never fires. A slow or
 * dropped connection to Google then made `page.goto` time out and logged network
 * errors in the console. Tests answer it locally with an empty stylesheet, so they
 * do not depend on the internet; the page falls back to the CSS font stacks.
 */
const GOOGLE_FONTS_CSS = 'https://fonts.googleapis.com/**'

export const test = base.extend<{ stubGoogleFonts: void }>({
  stubGoogleFonts: [
    async ({ context }, use) => {
      await context.route(GOOGLE_FONTS_CSS, (route) =>
        route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
      )
      await use()
    },
    { auto: true },
  ],
})

export { expect }

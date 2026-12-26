/**
 * Base `test` for every E2E spec (Issue #26).
 *
 * It used to answer the Google Fonts stylesheet locally, because a slow connection
 * to Google blocked `page.goto`. The fonts are now served with the app (Issue #79),
 * so the tests run with the real fonts and need nothing from Google.
 */
export { expect, test } from '@playwright/test'

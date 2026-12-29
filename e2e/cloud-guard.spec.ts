import { expect, test } from './fixtures/base'

/** The guard in fixtures/base.ts (Issue #84). The address is answered locally: nothing leaves this computer. */
const CLOUD_URL = 'https://firestore.googleapis.com/v1/projects/any'

test('a page that asks the real Firebase fails its test', async ({ page }) => {
  test.fail()
  await page.route(CLOUD_URL, (route) => route.fulfill({ status: 200, body: '' }))
  await page.goto('/')
  await page.evaluate((url) => fetch(url, { mode: 'no-cors' }).then(() => undefined), CLOUD_URL)
})

test('the app itself uses only the emulators', async ({ page }) => {
  const hosts = new Set<string>()
  page.on('request', (request) => hosts.add(new URL(request.url()).host))
  await page.goto('/marketplace')
  await expect.poll(() => [...hosts]).toContain('127.0.0.1:8080')
})

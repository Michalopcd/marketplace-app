import { expect, test } from './fixtures/listings'

/**
 * Startup assets of HOME (Issue #79): fonts come with the app, not from Google,
 * and category cards fetch the small cover photos on a phone.
 */
test.describe('HOME startup assets (Issue #79)', () => {
  test('uses the self-hosted fonts and never calls Google Fonts', async ({ page, baseURL }) => {
    const fonts: string[] = []
    const google: string[] = []
    page.on('request', (request) => {
      if (request.resourceType() === 'font') fonts.push(request.url())
      if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) google.push(request.url())
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // A face is "loaded" only if its file was fetched and decoded.
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...new Set([...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replaceAll('"', '')))].sort(),
        ),
      )
      .toEqual(['Bodoni Moda', 'DM Serif Display', 'Manrope'])
    expect(google).toEqual([])
    for (const url of fonts) expect(url).toContain(baseURL)
  })

  test('category cards on a phone fetch the 360 px photos only', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    const urls: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/images/categories/')) urls.push(new URL(request.url()).pathname)
    })
    await page.goto('/')
    const photo = page.locator('img[src="/images/categories/fashion-women.webp"]')
    await photo.scrollIntoViewIfNeeded()
    await expect
      .poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true)
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) expect(url).toMatch(/-360\.webp$/)
  })
})

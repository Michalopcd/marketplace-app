import { expect, test } from './fixtures/base'

/**
 * Issue #84: the page is shown before its fonts arrive. The text must not wrap differently
 * then: on a 412 px phone the hero buttons went from one row to two and moved the photo.
 */
test.describe('Fonts arriving after the first render (Issue #84)', () => {
  for (const width of [375, 412, 430, 1440]) {
    test(`the HOME hero does not move at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 823 })
      let release = () => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/*.woff2', async (route) => {
        await released
        await route.continue()
      })
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      const hero = page.getByRole('region', { name: 'Daj rzeczom drugie życie' })
      await expect(hero).toBeVisible()
      const layout = async () => ({
        photo: await hero.getByRole('img').boundingBox(),
        heading: await hero.getByRole('heading', { level: 1 }).boundingBox(),
      })
      const before = await layout()

      release()
      // Exactly "Manrope": the fallback faces are called "Manrope Roboto" and "Manrope Arial".
      await expect
        .poll(() => page.evaluate(() => [...document.fonts].some((face) => face.status === 'loaded' && face.family.replaceAll('"', '') === 'Manrope')))
        .toBe(true)
      await page.evaluate(() => document.fonts.ready)
      expect(await layout()).toEqual(before)
    })
  }
})

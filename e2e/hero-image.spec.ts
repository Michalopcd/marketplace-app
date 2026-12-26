import type { Page } from '@playwright/test'
import { expect, test } from './fixtures/listings'

/**
 * Hero photo (Issue #79): index.html preloads it on HOME with the same srcset
 * and sizes as the <img>. On a phone and on a desktop the photo is fetched once,
 * in the width that fits, and shown; other pages do not fetch it at all.
 */
const HERO_PHOTO = 'photo-1788500304966-2c60274a5de7'
const HERO_ALT = 'Starannie wybrane ubrania wiszące w jasnym studio'

function heroRequests(page: Page): string[] {
  const urls: string[] = []
  page.on('request', (request) => {
    if (request.url().includes(HERO_PHOTO)) urls.push(request.url())
  })
  return urls
}

const SIZES = [
  // 375 px × DPR 1 at 100vw → the 480 px file.
  { name: 'phone', viewport: { width: 375, height: 812 }, width: 480 },
  // 1440 px at 50vw = 720 px → the 800 px file.
  { name: 'desktop', viewport: { width: 1440, height: 900 }, width: 800 },
] as const

test.describe('Hero photo (Issue #79)', () => {
  for (const size of SIZES) {
    test(`HOME on a ${size.name}: fetched once, at w=${size.width}, and shown`, async ({ page }) => {
      await page.setViewportSize(size.viewport)
      const urls = heroRequests(page)
      await page.goto('/')

      const hero = page.getByRole('img', { name: HERO_ALT })
      await expect(hero).toBeVisible()
      await expect.poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
      expect(await hero.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain(`w=${size.width}&`)
      await expect(hero).toHaveAttribute('fetchpriority', 'high')
      await expect(hero).not.toHaveAttribute('loading', 'lazy')
      await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(1)

      expect(urls, 'one download of the hero photo').toHaveLength(1)
      expect(urls[0]).toContain(`w=${size.width}&`)
    })
  }

  test('other pages do not preload or fetch the hero photo', async ({ page }) => {
    const urls = heroRequests(page)
    for (const path of ['/marketplace', '/auth/login']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(0)
    }
    expect(urls).toEqual([])
  })
})

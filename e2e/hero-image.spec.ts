import type { Page } from '@playwright/test'
import { expect, test } from './fixtures/listings'

/**
 * Hero photo (Issue #79): index.html preloads it on HOME with the same srcset
 * and sizes as the <img>. The files come with the app, in AVIF (Issue #84). On a phone
 * and on a desktop the photo is fetched once, in the width that fits, and shown;
 * other pages do not fetch it at all.
 */
const HERO_PHOTO = '/images/home/hero-'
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
  // 1440 px: the photo is 689 px wide → the 720 px file.
  { name: 'desktop', viewport: { width: 1440, height: 900 }, width: 720 },
] as const

test.describe('Hero photo (Issue #79)', () => {
  for (const size of SIZES) {
    test(`HOME on a ${size.name}: fetched once, ${size.width} px wide, and shown`, async ({ page, baseURL }) => {
      await page.setViewportSize(size.viewport)
      const urls = heroRequests(page)
      const foreign: string[] = []
      page.on('request', (request) => {
        // The emulators have their own ports on this host.
        if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') foreign.push(request.url())
      })
      const file = `${baseURL}/images/home/hero-${size.width}.avif`
      await page.goto('/')

      const hero = page.getByRole('img', { name: HERO_ALT })
      await expect(hero).toBeVisible()
      await expect.poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
      expect(await hero.evaluate((img: HTMLImageElement) => img.currentSrc)).toBe(file)
      await expect(hero).toHaveAttribute('fetchpriority', 'high')
      await expect(hero).not.toHaveAttribute('loading', 'lazy')
      await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(1)

      expect(urls, 'one download of the hero photo').toEqual([file])
      expect(foreign, 'requests to other domains').toEqual([])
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

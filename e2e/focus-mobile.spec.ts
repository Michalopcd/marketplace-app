import type { Page } from '@playwright/test'
import { logIn } from './fixtures/auth'
import { createListingsAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Focus and the sticky phone header (Issue #83, WCAG 2.4.11), at 375×812 in every
 * engine. Going back with Shift+Tab scrolls up, so each stop comes in at the top
 * of the screen, where the header could hide it.
 */

/** Two frames: the browser's own scroll, then the one of `useFocusBelowHeader`. */
async function nextFrames(page: Page) {
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
}

/** The focused element in <main> and how many pixels of its top the header hides; `null` outside <main>. */
async function hiddenByHeader(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement
    const header = document.querySelector('header')
    if (!el?.matches('main *') || !header) return null
    return {
      name: `${el.tagName.toLowerCase()} "${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? ''}"`,
      pixels: Math.round(header.getBoundingClientRect().bottom - el.getBoundingClientRect().top),
    }
  })
}

test.describe('Focus below the sticky header (Issue #83)', () => {
  test('Shift+Tab from the bottom of a page never stops under the header', async ({ page, registeredUser }) => {
    await createListingsAs(
      registeredUser,
      Array.from({ length: 4 }, (_, i) => ({ title: `Lampa fokusu ${i + 1}`, fields: { photos: 1 } })),
    )
    await logIn(page, registeredUser)

    const pages = [
      { path: '/marketplace', ready: () => expect(loc.productCards(page).nth(3)).toBeVisible() },
      { path: '/profile/edit', ready: () => expect(page.getByLabel('Imię')).toHaveValue(registeredUser.displayName) },
      { path: '/listing/create', ready: () => expect(loc.publish(page)).toBeVisible() },
    ]
    for (const { path, ready } of pages) {
      await page.goto(path)
      await ready()
      // Start on the first link of the footer, below everything in <main>.
      await page.getByRole('contentinfo').getByRole('link').first().focus()

      const hidden: string[] = []
      let stops = 0
      // Up to the header, or 40 stops on a long list.
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Shift+Tab')
        await nextFrames(page)
        const stop = await hiddenByHeader(page)
        if (!stop) break
        stops++
        if (stop.pixels > 0) hidden.push(`${stop.name}: ${stop.pixels} px`)
      }
      expect.soft(stops, `stops in <main> on ${path}`).toBeGreaterThan(3)
      expect.soft(hidden, `behind the header on ${path}`).toEqual([])
    }
  })

  test('quick Tabs from the last card to the footer do not pull the page back', async ({ page, ownListing }) => {
    await page.goto('/')
    await expect(loc.productCards(page).filter({ hasText: ownListing.title })).toBeVisible()
    // Two Tabs within one frame: a key press cannot promise that, two focus() calls can.
    await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLElement>('main a[href]')]
      links.at(-1)?.focus()
      document.querySelector<HTMLElement>('footer a[href]')?.focus()
    })
    await nextFrames(page)
    const logo = page.getByRole('contentinfo').getByRole('link').first()
    await expect(logo).toBeFocused()
    // Measured once, not polled: the page must not jump back even for a moment.
    const box = await logo.boundingBox()
    expect(box?.y).toBeGreaterThanOrEqual(0)
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(812)
  })

  test('a failed listing form moves focus to a field that is not under the header', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/listing/create')
    await loc.publish(page).click()
    await expect(loc.titleInput(page)).toBeFocused()
    await nextFrames(page)
    expect((await hiddenByHeader(page))?.pixels).toBeLessThanOrEqual(0)
  })

  test('a slow click on a button half under the header still counts', async ({ page, ownListing }) => {
    await page.goto('/marketplace')
    await expect(loc.productCards(page).filter({ hasText: ownListing.title }).first()).toBeVisible()
    const button = loc.filtersButton(page)
    // Half of the button goes under the header; the click lands on the visible half.
    await button.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
      window.scrollBy({ top: box.top + box.height / 2 - header, behavior: 'instant' })
    })
    const box = await button.boundingBox()
    const header = await page.getByRole('banner').boundingBox()
    if (!box || !header) throw new Error('The button or the header is not on screen.')
    const headerBottom = header.y + header.height
    expect(box.y).toBeLessThan(headerBottom)

    await page.mouse.move(box.x + box.width / 2, (headerBottom + box.y + box.height) / 2)
    await page.mouse.down()
    await nextFrames(page)
    await page.mouse.up()
    await expect(loc.filtersDialog(page)).toBeVisible()
  })
})

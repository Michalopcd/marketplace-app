import type { Page } from '@playwright/test'
import { favoriteIdsOf } from './emulator'
import { logIn } from './fixtures/auth'
import { expect, test } from './fixtures/listings'

/**
 * Sprint 5 audit (Issue #60): the views of #54–#59 at 375, 768 and 1440 px on
 * the emulators. Checks horizontal overflow, the console, and the favorite heart
 * with the keyboard alone: visible focus, `aria-pressed`, its name and the polite
 * announcement. Colour contrast is measured separately, see docs/audits/sprint-5-audit.md.
 */
const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const

async function expectNoHorizontalScroll(page: Page, path: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0)
}

for (const viewport of VIEWPORTS) {
  test.describe(`Sprint 5 views at ${viewport.width} px`, () => {
    test.use({ viewport })

    test('fit the screen; the card heart works with the keyboard and is announced', async ({
      page,
      ownListing,
      otherUser,
      consoleErrors,
    }) => {
      await logIn(page, otherUser)

      for (const path of ['/', `/product/${ownListing.id}`, '/favorites', '/profile', '/profile/edit']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        await expectNoHorizontalScroll(page, path)
      }

      const search = `/marketplace?query=${encodeURIComponent(ownListing.title)}`
      await page.goto(search)
      const heart = page.getByRole('button', { name: `Ulubione: ${ownListing.title}` })
      await expect(heart).toHaveAttribute('aria-pressed', 'false')
      await expectNoHorizontalScroll(page, search)

      // Reach the heart by keyboard (Shift+Tab, Tab), so the focus ring is the keyboard one.
      await heart.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(heart).toBeFocused()
      const ring = await heart.evaluate((el) => getComputedStyle(el).outlineStyle)
      expect(ring, 'focus ring on the heart').not.toBe('none')

      await page.keyboard.press('Enter')
      await expect(heart).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('status').filter({ hasText: 'Dodano do ulubionych.' })).toBeAttached()
      await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([ownListing.id])

      await page.keyboard.press('Space')
      await expect(heart).toHaveAttribute('aria-pressed', 'false')
      await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([])
      expect(consoleErrors).toEqual([])
    })
  })
}

import type { Page } from '@playwright/test'
import { expect, logIn, test } from './fixtures/auth'
import { loc } from './helpers'

/**
 * Sprint 3 audit (Issue #26): auth views at 375, 768 and 1440 px on the Firebase
 * Auth Emulator. Checks keyboard use, focus, ARIA, horizontal overflow and the
 * console. Colour contrast is measured separately, see docs/audits/sprint-3-audit.md.
 */
const VIEWPORTS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
] as const

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
}

for (const viewport of VIEWPORTS) {
  test.describe(`Auth views at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    test('login and registration fit the screen and log nothing to the console', async ({ page, consoleErrors }) => {
      for (const path of ['/auth/login', '/auth/register']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoHorizontalScroll(page)
      }
      expect(consoleErrors).toEqual([])
    })

    test('the login form works with the keyboard alone', async ({ page, registeredUser }) => {
      await page.goto('/auth/login')

      await loc.emailInput(page).focus()
      await page.keyboard.type(registeredUser.email)
      await page.keyboard.press('Tab')
      await expect(loc.passwordInput(page)).toBeFocused()
      await page.keyboard.type(registeredUser.password)
      await page.keyboard.press('Enter')

      // Below 768 px the header shows the profile photo link instead of the menu (Issue #57).
      await expect(viewport.width < 768 ? loc.profilePhotoLink(page) : loc.accountButton(page)).toBeVisible()
    })

    test('the profile fits the screen and the account menu follows the disclosure pattern', async ({
      page,
      registeredUser,
      consoleErrors,
    }) => {
      await logIn(page, registeredUser)
      await page.goto('/profile')
      await expect(loc.profileHeading(page)).toBeVisible()
      await expectNoHorizontalScroll(page)

      if (viewport.width < 768) {
        // Phones (Issue #57): a 36×36 photo linking to the profile; logout is in the drawer.
        const photo = loc.profilePhotoLink(page)
        await expect(photo).toHaveAccessibleName(`Mój profil: ${registeredUser.displayName}`)
        await expect(loc.accountButton(page)).toBeHidden()
        const avatar = await photo.locator('span').first().boundingBox()
        expect(avatar?.width).toBe(36)
        expect(avatar?.height).toBe(36)
        await photo.focus()
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(/\/profile$/)
        expect(consoleErrors).toEqual([])
        return
      }

      const button = loc.accountButton(page)
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      await expect(button).toHaveAttribute('aria-controls', /.+/)

      // Opens with Enter; Tab walks the list; leaving it closes the menu.
      await button.focus()
      await page.keyboard.press('Enter')
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      const list = loc.accountList(page)
      await expect(list).toBeVisible()
      await expectNoHorizontalScroll(page)

      await page.keyboard.press('Tab')
      await expect(list.getByRole('link', { name: 'Moje konto' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(list.getByRole('button', { name: 'Wyloguj się' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(list).toHaveCount(0)
      await expect(button).toHaveAttribute('aria-expanded', 'false')

      // Escape closes it and focus goes back to the button.
      await button.focus()
      await page.keyboard.press('Space')
      await expect(list).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(list).toHaveCount(0)
      await expect(button).toBeFocused()

      expect(consoleErrors).toEqual([])
    })
  })
}

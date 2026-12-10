import { expect, test } from './fixtures/base'
import { logIn, test as authTest } from './fixtures/auth'
import { loc } from './helpers'

/**
 * Scenario 3 (Issue #15): mobile viewport (375×812).
 *
 * A — Filters drawer: open, pick a category, apply, verify results.
 * B — Load more: 24 available items, page size 20, one "load more" click.
 *
 * This file is matched only by the `mobile` Playwright project (375×812)
 * and ignored by `desktop` via `testIgnore: /mobile\.spec/`.
 */

test.describe('Mobile browsing', () => {
  test('opens the filters drawer, selects a category and applies', async ({
    page,
  }) => {
    await page.goto('/marketplace', { waitUntil: 'domcontentloaded' })

    // Sidebar is hidden on mobile (max-lg:hidden).
    await expect(loc.filtersSidebar(page)).not.toBeVisible()

    // Open the drawer.
    await loc.filtersButton(page).click()
    const dialog = loc.filtersDialog(page)
    await expect(dialog).toBeVisible()

    // Select "Elektronika" inside the dialog.
    await dialog.getByRole('radio', { name: 'Elektronika' }).click()

    // Apply by clicking "Pokaż…".
    await loc.showResults(page).click()
    await expect(dialog).not.toBeVisible()

    // URL reflects the filter and results are narrowed to 5 electronics items.
    await expect(page).toHaveURL(/category=electronics/)
    await expect(loc.productCards(page)).toHaveCount(5)
  })

  test('loads more products on tap', async ({ page }) => {
    await page.goto('/marketplace', { waitUntil: 'domcontentloaded' })

    // Initial page: 20 cards (PAGE_SIZE), "load more" visible.
    await expect(loc.productCards(page)).toHaveCount(20)
    await expect(loc.loadMore(page)).toBeVisible()

    // Tap "load more" → all 24 available items shown.
    await loc.loadMore(page).click()
    await expect(loc.productCards(page)).toHaveCount(24)

    // No more items to load.
    await expect(loc.loadMore(page)).not.toBeVisible()
  })
})

/**
 * Issue #26: the account on a phone (375×812), on the Firebase Auth Emulator.
 * The header icon opens the account menu; the drawer also has the account.
 */
authTest.describe('Mobile account', () => {
  authTest('the account icon opens the menu with the profile link', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)

    const button = loc.accountButton(page)
    await expect(button).toHaveAccessibleName(`Menu konta: ${registeredUser.displayName}`)
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')

    const list = loc.accountList(page)
    await expect(list).toBeVisible()
    // The panel fits the 375 px screen.
    const box = await list.boundingBox()
    expect(box).not.toBeNull()
    expect((box?.x ?? -1)).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375)

    await list.getByRole('link', { name: 'Moje konto' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(loc.profileData(page)).toContainText(registeredUser.email)
    await expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  authTest('Escape closes the account menu and returns focus to its button', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)

    await loc.accountButton(page).click()
    await expect(loc.accountList(page)).toBeVisible()
    await page.keyboard.press('Escape')

    await expect(loc.accountList(page)).toHaveCount(0)
    await expect(loc.accountButton(page)).toBeFocused()
  })

  authTest('the drawer shows the account and logs out from there', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile')

    await loc.openMenu(page).click()
    const drawer = loc.drawer(page)
    const account = drawer.getByRole('region', { name: 'Twoje konto' })
    await expect(account).toContainText(registeredUser.displayName)
    await expect(account).toContainText(registeredUser.email)
    await expect(account.getByRole('link', { name: 'Moje konto' })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Zaloguj się' })).toHaveCount(0)

    await account.getByRole('button', { name: 'Wyloguj się' }).click()

    await expect(drawer).toBeHidden()
    await expect(page).toHaveURL(/\/$/)
    await expect(loc.headerLoginLink(page)).toBeVisible()
  })

  authTest('a guest sees "Zaloguj się" in the drawer and no account section', async ({ page }) => {
    await page.goto('/')

    await loc.openMenu(page).click()
    const drawer = loc.drawer(page)
    await expect(drawer.getByRole('link', { name: 'Zaloguj się' })).toBeVisible()
    await expect(drawer.getByRole('region', { name: 'Twoje konto' })).toHaveCount(0)
  })
})

import { randomUUID } from 'node:crypto'
import { logIn, test as authTest } from './fixtures/auth'
import { createListingsAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Scenario 3 (Issue #15, real data since #54): mobile viewport (375×812).
 *
 * A — Filters drawer: open, pick a category, apply, verify results.
 * B — Load more: 22 matching listings, page size 20, one "load more" tap.
 *
 * The listings are created in Firestore by the test (no sample data – D3) and
 * titled with a token only this test uses, so other emulator data never counts.
 *
 * This file is matched only by the `mobile` Playwright project (375×812)
 * and ignored by `desktop` via `testIgnore: /mobile\.spec/`.
 */

test.describe('Mobile browsing', () => {
  test('opens the filters drawer, selects a category and applies', async ({
    page,
    registeredUser,
  }) => {
    const token = `mob${randomUUID().slice(0, 6)}`
    await createListingsAs(registeredUser, [
      { title: `Słuchawki ${token}`, fields: { category: 'electronics', photos: 1 } },
      { title: `Głośnik ${token}`, fields: { category: 'electronics', photos: 1 } },
      { title: `Wazon ${token}`, fields: { category: 'home', photos: 1 } },
    ])
    await page.goto(`/marketplace?query=${token}`, { waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(3)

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

    // URL reflects the filter and results are narrowed to the 2 electronics items.
    await expect(page).toHaveURL(/category=electronics/)
    await expect(loc.productCards(page)).toHaveCount(2)
  })

  test('loads more products on tap', async ({ page, registeredUser }) => {
    test.setTimeout(120_000) // 22 listings with a photo each are created first.
    const token = `wiecej${randomUUID().slice(0, 6)}`
    await createListingsAs(
      registeredUser,
      Array.from({ length: 22 }, (_, i) => ({
        title: `Książka ${i + 1} ${token}`,
        fields: { category: 'other' as const, photos: 1 },
      })),
    )
    await page.goto(`/marketplace?query=${token}`, { waitUntil: 'domcontentloaded' })

    // Initial page: 20 cards (PAGE_SIZE), "load more" visible.
    await expect(loc.productCards(page)).toHaveCount(20)
    await expect(loc.loadMore(page)).toBeVisible()

    // Tap "load more" → all 22 matching items shown.
    await loc.loadMore(page).click()
    await expect(loc.productCards(page)).toHaveCount(22)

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

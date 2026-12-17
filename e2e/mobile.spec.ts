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
 * Issue #26 / #57: the account on a phone (375×812), on the Firebase Auth Emulator.
 * The header shows only the 36×36 profile photo, a link to the profile; the
 * account and logout are in the drawer. The account menu's keyboard pattern is
 * covered from 768 px in auth-a11y.spec.ts.
 */
authTest.describe('Mobile account', () => {
  authTest('the header photo links to the profile, without the name', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)

    const photo = loc.profilePhotoLink(page)
    await expect(photo).toHaveAccessibleName(`Mój profil: ${registeredUser.displayName}`)
    await expect(photo).not.toContainText(registeredUser.displayName)
    await expect(loc.accountButton(page)).toBeHidden()

    // Vertically centred with the menu button on the left.
    const photoBox = await photo.boundingBox()
    const menuBox = await loc.openMenu(page).boundingBox()
    const centre = (box: { y: number; height: number } | null) => (box ? box.y + box.height / 2 : NaN)
    expect(Math.abs(centre(photoBox) - centre(menuBox))).toBeLessThanOrEqual(1)

    await photo.click()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(loc.profileCard(page, registeredUser.displayName)).toBeVisible()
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

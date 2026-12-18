import { favoriteIdsOf } from './emulator'
import { logIn, submitLogin } from './fixtures/auth'
import { expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Favorites in Firestore (Issue #58, D2): PRODUCT DETAILS saves the heart for
 * the signed-in user, it survives a reload, and a guest is sent to LOGIN and
 * back. `ownListing` belongs to another account, so the heart is shown; teardown removes only the
 * test accounts' data (their favorites included).
 */
test.describe('Favorites on PRODUCT DETAILS', () => {
  test('a signed-in user adds a favorite that stays after a reload, then removes it', async ({
    page,
    ownListing,
    otherUser,
    consoleErrors,
  }) => {
    await logIn(page, otherUser)
    await page.goto(`/product/${ownListing.id}`)

    await loc.addFavorite(page).click()
    await expect(loc.removeFavorite(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('Dodano do ulubionych.')).toBeVisible()
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([ownListing.id])

    await page.reload()
    await expect(loc.removeFavorite(page)).toHaveAttribute('aria-pressed', 'true')

    await loc.removeFavorite(page).click()
    await expect(loc.addFavorite(page)).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([])
    expect(consoleErrors).toEqual([])
  })

  test('a guest is sent to LOGIN and comes back to the listing', async ({ page, ownListing, otherUser }) => {
    await page.goto(`/product/${ownListing.id}`)
    await loc.addFavorite(page).click()
    await expect(page).toHaveURL(/\/auth\/login$/)

    await submitLogin(page, otherUser)

    await expect(page).toHaveURL(new RegExp(`/product/${ownListing.id}$`))
    // Nothing was saved for the guest's click (no session-only favorites).
    await expect(loc.addFavorite(page)).toHaveAttribute('aria-pressed', 'false')
    expect(await favoriteIdsOf(otherUser.localId)).toEqual([])
  })
})

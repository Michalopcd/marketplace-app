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

/**
 * Favorites UI (Issue #59): the heart on a MARKETPLACE card, the FAVORITES page
 * and PRODUCT DETAILS read one state; removing on FAVORITES updates the page
 * without a reload. Search by the unique title keeps the card list to this test's listing.
 */
test.describe('Favorites on cards and the FAVORITES page', () => {
  const cardHeart = (page: import('@playwright/test').Page, title: string) =>
    page.getByRole('button', { name: `Ulubione: ${title}` })

  test('add on a card → FAVORITES → same state on details → remove on FAVORITES', async ({
    page,
    ownListing,
    otherUser,
    consoleErrors,
  }) => {
    await logIn(page, otherUser)
    await page.goto(`/marketplace?query=${encodeURIComponent(ownListing.title)}`)

    await cardHeart(page, ownListing.title).click()
    await expect(cardHeart(page, ownListing.title)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([ownListing.id])

    await page.getByRole('banner').getByRole('link', { name: 'Ulubione' }).click()
    await expect(page).toHaveURL(/\/favorites$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Ulubione' })).toBeVisible()
    await expect(page.getByRole('heading', { name: ownListing.title })).toBeVisible()

    // The same favorite on PRODUCT DETAILS, then back.
    await page.getByRole('link', { name: ownListing.title }).click()
    await expect(loc.removeFavorite(page)).toHaveAttribute('aria-pressed', 'true')
    await page.goBack()

    await cardHeart(page, ownListing.title).click()
    await expect(page.getByRole('heading', { name: ownListing.title })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Przeglądaj ogłoszenia' })).toHaveAttribute('href', '/marketplace')
    await expect(page.getByRole('heading', { level: 1, name: 'Ulubione' })).toBeFocused()
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([])
    expect(consoleErrors).toEqual([])
  })

  test('a guest’s card heart leads to LOGIN and back; after signing out FAVORITES needs a login again', async ({
    page,
    ownListing,
    otherUser,
  }) => {
    const search = `/marketplace?query=${encodeURIComponent(ownListing.title)}`
    await page.goto(search)
    await cardHeart(page, ownListing.title).click()
    await expect(page).toHaveURL(/\/auth\/login$/)

    await submitLogin(page, otherUser)
    await expect(page).toHaveURL(new RegExp(`/marketplace\\?query=`))
    await expect(cardHeart(page, ownListing.title)).toHaveAttribute('aria-pressed', 'false')

    await loc.accountButton(page).click()
    await loc.logoutButton(page).click()
    // Signing out has finished (as in auth-flow), so the reload below cannot restore the session.
    await expect(loc.headerLoginLink(page)).toBeVisible()
    await page.goto('/favorites')
    await expect(page).toHaveURL(/\/auth\/login$/)
    expect(await favoriteIdsOf(otherUser.localId)).toEqual([])
  })
})

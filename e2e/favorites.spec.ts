import { favoriteIdsOf } from './emulator'
import { logIn, submitLogin } from './fixtures/auth'
import { addFavoritesAs, createListingsAtOnceAs, expect, test } from './fixtures/listings'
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

  test('more than 20 favorites load 20 at a time; removing and Back keep the page (Issue #84)', async ({
    page,
    registeredUser,
    otherUser,
    consoleErrors,
  }) => {
    test.setTimeout(120_000) // 24 listings with a photo each are created first.
    const created = await createListingsAtOnceAs(
      registeredUser,
      Array.from({ length: 24 }, (_, i) => ({ title: `Ulubiona rzecz ${i + 101}`, fields: { category: 'other' as const, photos: 1 } })),
    )
    await addFavoritesAs(otherUser, created.map(({ id }) => id))
    await logIn(page, otherUser)
    await page.goto('/favorites', { waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(20)

    await loc.loadMore(page).press('Enter')
    await expect(loc.productCards(page)).toHaveCount(24)
    await expect(loc.productCards(page).nth(20).getByRole('link').first()).toBeFocused()
    await expect(loc.loadMore(page)).toHaveCount(0)
    await expect(page).toHaveURL(/\/favorites\?page=2$/)
    const titles = await loc.productCards(page).getByRole('heading').allTextContents()
    expect(new Set(titles).size).toBe(24)

    await cardHeart(page, titles[22]).click()
    await expect(loc.productCards(page)).toHaveCount(23)
    await expect(page.getByText(`Usunięto z ulubionych: ${titles[22]}.`)).toBeAttached()

    await page.getByRole('link', { name: titles[21], exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: titles[21] })).toBeVisible()
    await page.goBack()
    await expect(loc.productCards(page)).toHaveCount(23)
    expect(consoleErrors).toEqual([])
  })

  test('a favorite older than the 100 newest keeps its heart, is on FAVORITES and can be removed (Issue #84)', async ({
    page,
    ownListing,
    otherUser,
    consoleErrors,
  }) => {
    await addFavoritesAs(otherUser, [ownListing.id])
    // Favorites of deleted listings: FAVORITES skips them all and goes on to the old one.
    await addFavoritesAs(otherUser, Array.from({ length: 104 }, (_, i) => `deleted-${i}`))
    await logIn(page, otherUser)

    await page.goto(`/marketplace?query=${encodeURIComponent(ownListing.title)}`, { waitUntil: 'domcontentloaded' })
    await expect(cardHeart(page, ownListing.title)).toHaveAttribute('aria-pressed', 'true')

    await page.goto('/favorites', { waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(1)
    await cardHeart(page, ownListing.title).click()
    await expect(page.getByText(`Usunięto z ulubionych: ${ownListing.title}.`)).toBeAttached()
    await expect.poll(async () => (await favoriteIdsOf(otherUser.localId)).includes(ownListing.id)).toBe(false)

    await page.goto(`/product/${ownListing.id}`, { waitUntil: 'domcontentloaded' })
    await expect(loc.addFavorite(page)).toHaveAttribute('aria-pressed', 'false')
    expect(consoleErrors).toEqual([])
  })
})

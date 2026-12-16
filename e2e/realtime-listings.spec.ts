import { randomUUID } from 'node:crypto'
import {
  createListingAs,
  deleteListingAs,
  expect,
  test,
  updateListingAs,
} from './fixtures/listings'
import { loc } from './helpers'

/**
 * Issue #54 – real Firestore data with real-time listeners.
 *
 * Another client (the owner, through the SDK and the real Security Rules)
 * changes listings while the page stays open; the page must follow without a
 * reload. The emulator may hold other listings, so each test searches for a
 * token only its own titles contain. Nothing outside the test account is
 * touched: `uniqueUser`'s teardown removes its listings, photos and profile.
 */
const STALE_NOTICE = /Brak połączenia z serwerem\. Ogłoszenia mogą być nieaktualne/
/** No matches for the token, or an empty catalogue: depends on what else the emulator holds. */
const NOTHING_TO_SHOW = /^(Brak wyników|Jeszcze nic tu nie ma)$/

test.describe('Real-time listings (Issue #54)', () => {
  test('MARKETPLACE shows a new listing, its edit and its sale without a reload', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    const token = `live${randomUUID().slice(0, 6)}`
    await page.goto(`/marketplace?query=${token}`, { waitUntil: 'domcontentloaded' })

    const results = loc.resultsRegion(page)
    await expect(results.getByRole('heading', { name: NOTHING_TO_SHOW })).toBeVisible()

    const listing = await createListingAs(registeredUser, `Rower miejski ${token}`, {
      category: 'sports',
      price: 450,
    })
    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText(`Rower miejski ${token}`)

    await updateListingAs(registeredUser, listing.id, { title: `Rower trekkingowy ${token}` })
    await expect(cards.first()).toContainText(`Rower trekkingowy ${token}`)

    // A sold listing leaves the MARKETPLACE (Sprint 2 rule).
    await updateListingAs(registeredUser, listing.id, { isSold: true })
    await expect(cards).toHaveCount(0)
    await expect(results.getByRole('heading', { name: NOTHING_TO_SHOW })).toBeVisible()

    expect(consoleErrors).toEqual([])
  })

  test('HOME shows the newest listing in "Świeżo dodane" without a reload', async ({
    page,
    registeredUser,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const featured = page.getByRole('region', { name: 'Świeżo dodane' })
    // Settled: either cards or the empty state, never the loading skeletons.
    await expect(featured.getByRole('status')).not.toHaveText('Ładowanie produktów…')

    const title = `Fotel uszak ${randomUUID().slice(0, 6)}`
    await createListingAs(registeredUser, title, { category: 'home', price: 300 })

    await expect(featured.getByRole('link', { name: title })).toBeVisible()
  })

  test('a direct visit opens PRODUCT DETAILS; a deletion elsewhere shows "Nie znaleziono"', async ({
    page,
    registeredUser,
  }) => {
    const title = `Biurko dębowe ${randomUUID().slice(0, 6)}`
    const listing = await createListingAs(registeredUser, title, { category: 'home', price: 650 })

    await page.goto(`/product/${listing.id}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()

    await deleteListingAs(registeredUser, listing.id)

    await expect(loc.notFoundHeading(page)).toBeVisible()
    await expect(loc.marketplaceLink(page)).toBeVisible()
  })

  test('after a lost connection, says the data may be out of date, then catches up', async ({
    page,
    context,
    registeredUser,
  }) => {
    const token = `siec${randomUUID().slice(0, 6)}`
    await createListingAs(registeredUser, `Namiot 2-osobowy ${token}`, {
      category: 'sports',
      price: 220,
    })
    await page.goto(`/marketplace?query=${token}`, {
      waitUntil: 'domcontentloaded',
    })
    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(1)

    // The grid's live region announces the notice; the visible copy is hidden from AT.
    const announcement = loc.resultsRegion(page).getByRole('status')

    await context.setOffline(true)
    // The cached listings stay, marked as possibly out of date. Firestore takes a few
    // seconds to give up on the connection, hence the longer wait for this one check.
    await expect(announcement).toHaveText(STALE_NOTICE, { timeout: 30_000 })
    await expect(page.getByText(STALE_NOTICE, { exact: false }).last()).toBeVisible()
    await expect(cards).toHaveCount(1)

    // Added while this page is offline (the test runner is still online).
    await createListingAs(registeredUser, `Śpiwór puchowy ${token}`, {
      category: 'sports',
      price: 310,
    })

    await context.setOffline(false)
    await expect(announcement).toHaveText('', { timeout: 30_000 })
    await expect(page.getByText(STALE_NOTICE)).toHaveCount(0)
    await expect(cards).toHaveCount(2)
  })
})

import { randomUUID } from 'node:crypto'
import { createListingAs, createListingsAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Issue #55 – search, filters and sorting on real Firestore listings (desktop).
 *
 * The listings are created by the test and share a token only this run uses,
 * so other emulator data never counts. The search runs without Polish letters
 * ("zolta" finds "Żółta") and also looks at the description.
 */
test.describe('Search and filters on Firestore listings (Issue #55)', () => {
  test('search + category + sorting + price, kept in the URL and updated live', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    test.setTimeout(90_000) // Several listings with a photo each are created first.
    const token = `szuk${randomUUID().slice(0, 6)}`
    const phrase = `żółta kurtka ${token}`
    await createListingsAs(registeredUser, [
      { title: `Żółta kurtka ${token} wiosenna`, fields: { category: 'fashion', subcategory: 'women', price: 300, photos: 1 } },
      { title: `Żółta kurtka ${token} lekka`, fields: { category: 'fashion', subcategory: 'women', price: 150, photos: 1 } },
      { title: `Żółta kurtka ${token} męska`, fields: { category: 'fashion', subcategory: 'men', price: 200, photos: 1 } },
      {
        title: `Plecak turystyczny ${token}`,
        fields: { category: 'sports', price: 90, photos: 1, description: `Pasuje do: ${phrase}. Pojemność 30 l.` },
      },
    ])

    // Without Polish letters; one listing matches only through its description.
    await page.goto(`/marketplace?query=${encodeURIComponent(`zolta kurtka ${token}`)}`, {
      waitUntil: 'domcontentloaded',
    })
    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(4)
    await expect(cards.filter({ hasText: `Plecak turystyczny ${token}` })).toHaveCount(1)

    // Issue #84: another form of the words, in another order, finds the same listings.
    await loc.searchBox(page).fill(`kurtki ${token} żółtej`)
    await loc.searchBox(page).press('Enter')
    await expect(page).toHaveURL(/query=kurtki/)
    await expect(cards).toHaveCount(4)
    await loc.searchBox(page).fill(`kurtki ${token} czerwone`)
    await loc.searchBox(page).press('Enter')
    await expect(cards).toHaveCount(0)
    await loc.searchBox(page).fill(`zolta kurtka ${token}`)
    await loc.searchBox(page).press('Enter')
    await expect(cards).toHaveCount(4)

    const sidebar = loc.filtersSidebar(page)
    await sidebar.getByRole('radio', { name: 'Moda' }).click()
    await sidebar.getByRole('radio', { name: 'Kobiety' }).click()
    await expect(page).toHaveURL(/category=fashion/)
    await expect(page).toHaveURL(/subcategory=women/)
    await expect(cards).toHaveCount(2)

    await loc.sortSelect(page).selectOption('price-asc')
    await expect(page).toHaveURL(/sortBy=price-asc/)
    await expect(cards.first()).toContainText(`Żółta kurtka ${token} lekka`)
    await expect(cards.last()).toContainText(`Żółta kurtka ${token} wiosenna`)

    await sidebar.getByLabel('Cena maksymalna').fill('200')
    await sidebar.getByLabel('Cena maksymalna').press('Enter')
    await expect(page).toHaveURL(/maxPrice=200/)
    await expect(cards).toHaveCount(1)

    // A reload restores the same results from the URL.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText(`Żółta kurtka ${token} lekka`)

    // Live: the non-matching listing is saved first, the matching one second. The
    // listener delivers changes in order, so once the matching one shows, the other
    // has already been through the filters – the checks below can't pass too early.
    await createListingAs(registeredUser, `Żółta kurtka ${token} dziecięca`, {
      category: 'fashion',
      subcategory: 'kids',
      price: 80,
      photos: 1,
    })
    await createListingAs(registeredUser, `Żółta kurtka ${token} tania`, {
      category: 'fashion',
      subcategory: 'women',
      price: 120,
      photos: 1,
    })
    await expect(cards).toHaveCount(2)
    await expect(cards.first()).toContainText(`Żółta kurtka ${token} tania`)
    await expect(cards.filter({ hasText: 'dziecięca' })).toHaveCount(0)

    expect(consoleErrors).toEqual([])
  })
})

import { randomUUID } from 'node:crypto'
import { createListingAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Scenario 1 (Issue #15, real data since #54): HOME → MARKETPLACE → search →
 * category filter → sort by price → PRODUCT DETAILS → gallery navigation.
 *
 * The listings are created in Firestore by the test (no sample data – D3). The
 * emulator may hold other listings, so the search uses a token only this
 * test's titles contain.
 */
test.describe('Browsing flow', () => {
  test('navigates from Home through Marketplace search and filters to Product Details gallery', async ({
    page,
    registeredUser,
  }) => {
    const token = `szlak${randomUUID().slice(0, 6)}`
    const coat = await createListingAs(registeredUser, `Wełniany płaszcz ${token}`, {
      category: 'fashion',
      subcategory: 'women',
      price: 239,
      photos: 3,
    })
    await createListingAs(registeredUser, `Kurtka przejściowa ${token}`, {
      category: 'fashion',
      subcategory: 'men',
      price: 150,
    })
    await createListingAs(registeredUser, `Lampa stojąca ${token}`, { category: 'home', price: 80 })

    // ── HOME ───────────────────────────────────────────────────────────
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Daj rzeczom drugie życie')

    await page.getByRole('link', { name: 'Odkrywaj perełki' }).click()
    await expect(page).toHaveURL('/marketplace')

    // ── MARKETPLACE: search ────────────────────────────────────────────
    await loc.searchBox(page).fill(token)
    await loc.searchBox(page).press('Enter')

    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(3)

    // ── MARKETPLACE: category filter ───────────────────────────────────
    await loc.filtersSidebar(page).getByRole('radio', { name: 'Moda' }).click()
    await expect(page).toHaveURL(/category=fashion/)
    await expect(cards).toHaveCount(2)

    // ── MARKETPLACE: sort by price ascending ───────────────────────────
    await loc.sortSelect(page).selectOption('price-asc')
    await expect(page).toHaveURL(/sortBy=price-asc/)
    await expect(cards.first()).toContainText(`Kurtka przejściowa ${token}`)
    await expect(cards.nth(1)).toContainText(`Wełniany płaszcz ${token}`)

    // ── PRODUCT DETAILS ────────────────────────────────────────────────
    await cards.nth(1).getByRole('link').first().click()
    await expect(page).toHaveURL(`/product/${coat.id}`)
    await expect(
      page.getByRole('heading', { level: 1, name: `Wełniany płaszcz ${token}` }),
    ).toBeVisible()

    // ── Gallery (3 photos) ─────────────────────────────────────────────
    const gallery = loc.gallery(page)
    await expect(gallery).toBeVisible()
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 1 z 3')

    await loc.nextPhoto(page).click()
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 2 z 3')

    await gallery.getByRole('button', { name: 'Pokaż zdjęcie 3 z 3' }).click()
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 3 z 3')
  })
})

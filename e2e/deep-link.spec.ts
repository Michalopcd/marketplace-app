import { randomUUID } from 'node:crypto'
import { createListingAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Scenario 2 (Issue #15, real data since #54): deep-link with filters → page
 * reload preserves state → navigate to product → browser Back preserves URL
 * and results.
 *
 * Data: three fashion/women listings and one fashion/men listing created by
 * the test, all titled with a token only this test uses; the cheapest
 * women's listing comes first.
 */
test.describe('Deep-link with filters', () => {
  test('preserves filter state through reload and browser Back', async ({
    page,
    registeredUser,
  }) => {
    const token = `link${randomUUID().slice(0, 6)}`
    const women = { category: 'fashion', subcategory: 'women' } as const
    await createListingAs(registeredUser, `Sukienka lniana ${token}`, { ...women, price: 120 })
    const cheapest = await createListingAs(registeredUser, `Jeansy z wysokim stanem ${token}`, {
      ...women,
      price: 89.99,
    })
    await createListingAs(registeredUser, `Płaszcz wełniany ${token}`, { ...women, price: 239 })
    await createListingAs(registeredUser, `Koszula męska ${token}`, {
      category: 'fashion',
      subcategory: 'men',
      price: 60,
    })

    const deepLink = `/marketplace?query=${token}&category=fashion&subcategory=women&sortBy=price-asc`

    // ── Open deep-link ─────────────────────────────────────────────────
    await page.goto(deepLink, { waitUntil: 'domcontentloaded' })

    const sidebar = loc.filtersSidebar(page)
    await expect(sidebar.getByRole('radio', { name: 'Moda', exact: true })).toBeChecked()
    await expect(loc.sortSelect(page)).toHaveValue('price-asc')

    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(3)
    await expect(cards.first()).toContainText(`Jeansy z wysokim stanem ${token}`)

    // ── Reload → same state ────────────────────────────────────────────
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(deepLink)
    await expect(cards).toHaveCount(3)
    await expect(cards.first()).toContainText(`Jeansy z wysokim stanem ${token}`)
    await expect(sidebar.getByRole('radio', { name: 'Moda', exact: true })).toBeChecked()
    await expect(loc.sortSelect(page)).toHaveValue('price-asc')

    // ── Navigate to product, then go back ──────────────────────────────
    await cards.first().getByRole('link').first().click()
    await expect(page).toHaveURL(`/product/${cheapest.id}`)

    await page.goBack()
    await expect(page).toHaveURL(deepLink)
    await expect(cards).toHaveCount(3)
  })
})

import { expect, test } from '@playwright/test'
import { loc } from './helpers'

/**
 * Scenario 1 (Issue #15): HOME → MARKETPLACE → search → category filter →
 * sort by price → PRODUCT DETAILS → gallery navigation.
 *
 * Uses listing-1 "Wełniany płaszcz oversize" (fashion/women, 239 zł, 3 images)
 * as the target product – the only result matching "płaszcz" + category "Moda".
 */
test.describe('Browsing flow', () => {
  test('navigates from Home through Marketplace search and filters to Product Details gallery', async ({
    page,
  }) => {
    // ── HOME ───────────────────────────────────────────────────────────
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(
      page.getByRole('heading', { level: 1 }),
    ).toContainText('Daj rzeczom drugie życie')

    // Click the primary CTA leading to Marketplace.
    await page.getByRole('link', { name: 'Odkrywaj perełki' }).click()
    await expect(page).toHaveURL('/marketplace')

    // ── MARKETPLACE: search ────────────────────────────────────────────
    await loc.searchBox(page).fill('płaszcz')
    await loc.searchBox(page).press('Enter')

    // After searching "płaszcz" only listing-1 should match.
    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText('Wełniany płaszcz oversize')

    // ── MARKETPLACE: category filter ───────────────────────────────────
    await loc.filtersSidebar(page).getByRole('radio', { name: 'Moda' }).click()
    await expect(page).toHaveURL(/category=fashion/)

    // ── MARKETPLACE: sort by price ascending ───────────────────────────
    await loc.sortSelect(page).selectOption('price-asc')
    await expect(page).toHaveURL(/sortBy=price-asc/)

    // Still the only result.
    await expect(cards).toHaveCount(1)

    // ── PRODUCT DETAILS ────────────────────────────────────────────────
    await cards.first().getByRole('link').first().click()
    await expect(page).toHaveURL(/\/product\/listing-1/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Wełniany płaszcz oversize' }),
    ).toBeVisible()

    // ── Gallery (3 photos) ─────────────────────────────────────────────
    const gallery = loc.gallery(page)
    await expect(gallery).toBeVisible()
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 1 z 3')

    // Next photo.
    await loc.nextPhoto(page).click()
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 2 z 3')

    // Click thumbnail 3.
    await gallery
      .getByRole('button', { name: 'Pokaż zdjęcie 3 z 3' })
      .click()
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 3 z 3')
  })
})

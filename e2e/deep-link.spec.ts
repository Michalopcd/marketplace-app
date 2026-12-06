import { expect, test } from '@playwright/test'
import { loc } from './helpers'

/**
 * Scenario 2 (Issue #15): deep-link with filters → page reload preserves state
 * → navigate to product → browser Back preserves URL and results.
 *
 * Data: fashion/women sorted by price-asc → 7 listings.
 * Cheapest is listing-2 "Jeansy z wysokim stanem" (89,99 zł).
 */

const DEEP_LINK =
  '/marketplace?category=fashion&subcategory=women&sortBy=price-asc'

test.describe('Deep-link with filters', () => {
  test('preserves filter state through reload and browser Back', async ({
    page,
  }) => {
    // ── Open deep-link ─────────────────────────────────────────────────
    await page.goto(DEEP_LINK, { waitUntil: 'domcontentloaded' })

    // Heading reflects the subcategory.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Kobiety' }),
    ).toBeVisible()

    // Filter sidebar shows "Moda" checked.
    const sidebar = loc.filtersSidebar(page)
    await expect(
      sidebar.getByRole('radio', { name: 'Moda', exact: true }),
    ).toBeChecked()

    // Sort shows the right value.
    await expect(loc.sortSelect(page)).toHaveValue('price-asc')

    // 7 fashion/women cards (all available, none sold).
    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(7)

    // First card is the cheapest: listing-2.
    await expect(cards.first()).toContainText('Jeansy z wysokim stanem')

    // ── Reload → same state ────────────────────────────────────────────
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(DEEP_LINK)
    await expect(cards).toHaveCount(7)
    await expect(cards.first()).toContainText('Jeansy z wysokim stanem')
    await expect(
      sidebar.getByRole('radio', { name: 'Moda', exact: true }),
    ).toBeChecked()
    await expect(loc.sortSelect(page)).toHaveValue('price-asc')

    // ── Navigate to product, then go back ──────────────────────────────
    await cards.first().getByRole('link').first().click()
    await expect(page).toHaveURL(/\/product\/listing-2/)

    await page.goBack()
    await expect(page).toHaveURL(DEEP_LINK)
    await expect(cards).toHaveCount(7)
  })
})

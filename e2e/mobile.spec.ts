import { expect, test } from '@playwright/test'
import { loc } from './helpers'

/**
 * Scenario 3 (Issue #15): mobile viewport (375×812).
 *
 * A — Filters drawer: open, pick a category, apply, verify results.
 * B — Load more: 24 available items, page size 20, one "load more" click.
 *
 * This file is matched only by the `mobile` Playwright project (375×812)
 * and ignored by `desktop` via `testIgnore: /mobile\.spec/`.
 */

test.describe('Mobile browsing', () => {
  test('opens the filters drawer, selects a category and applies', async ({
    page,
  }) => {
    await page.goto('/marketplace', { waitUntil: 'domcontentloaded' })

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

    // URL reflects the filter and results are narrowed to 5 electronics items.
    await expect(page).toHaveURL(/category=electronics/)
    await expect(loc.productCards(page)).toHaveCount(5)
  })

  test('loads more products on tap', async ({ page }) => {
    await page.goto('/marketplace', { waitUntil: 'domcontentloaded' })

    // Initial page: 20 cards (PAGE_SIZE), "load more" visible.
    await expect(loc.productCards(page)).toHaveCount(20)
    await expect(loc.loadMore(page)).toBeVisible()

    // Tap "load more" → all 24 available items shown.
    await loc.loadMore(page).click()
    await expect(loc.productCards(page)).toHaveCount(24)

    // No more items to load.
    await expect(loc.loadMore(page)).not.toBeVisible()
  })
})

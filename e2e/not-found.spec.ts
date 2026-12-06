import { expect, test } from '@playwright/test'
import { loc } from './helpers'

/**
 * Scenario 4 (Issue #15): navigating to a non-existent product shows the
 * not-found state and the user can get back to Marketplace.
 */
test.describe('Non-existent product', () => {
  test('shows not-found state and links back to Marketplace', async ({
    page,
  }) => {
    await page.goto('/product/listing-999', { waitUntil: 'domcontentloaded' })

    // The not-found heading appears after the mock loading delay.
    await expect(loc.notFoundHeading(page)).toBeVisible()

    // A link to Marketplace is available.
    const link = loc.marketplaceLink(page)
    await expect(link).toBeVisible()

    // Click the link and verify Marketplace loads.
    await link.click()
    await expect(page).toHaveURL('/marketplace')
    await expect(loc.productCards(page).first()).toBeVisible()
  })
})

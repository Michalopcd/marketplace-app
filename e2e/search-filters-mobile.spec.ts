import { randomUUID } from 'node:crypto'
import { createListingsAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Issue #55 – search and filters on real Firestore listings on a phone (375×812).
 * Matched only by the `mobile` Playwright project (`testMatch: /mobile\.spec/`).
 */
test.describe('Search and filters on a phone (Issue #55)', () => {
  test('searches without Polish letters, filters in the drawer and keeps the URL', async ({
    page,
    registeredUser,
  }) => {
    test.setTimeout(90_000) // Listings with a photo each are created first.
    const token = `mszuk${randomUUID().slice(0, 6)}`
    await createListingsAs(registeredUser, [
      { title: `Skórzana torba ${token} czarna`, fields: { category: 'fashion', subcategory: 'women', condition: 'like-new', price: 140, photos: 1 } },
      { title: `Skórzana torba ${token} brązowa`, fields: { category: 'fashion', subcategory: 'women', condition: 'fair', price: 60, photos: 1 } },
      { title: `Skórzana torba ${token} na laptopa`, fields: { category: 'electronics', condition: 'like-new', price: 90, photos: 1 } },
    ])

    await page.goto('/marketplace', { waitUntil: 'domcontentloaded' })
    await loc.searchBox(page).fill(`skorzana torba ${token}`)
    await loc.searchBox(page).press('Enter')
    const cards = loc.productCards(page)
    await expect(cards).toHaveCount(3)

    await loc.filtersButton(page).click()
    const dialog = loc.filtersDialog(page)
    await expect(dialog).toBeVisible()
    await dialog.getByRole('radio', { name: 'Moda' }).click()
    await dialog.getByRole('radio', { name: 'Jak nowy' }).click()
    await loc.showResults(page).click()
    await expect(dialog).not.toBeVisible()

    await expect(page).toHaveURL(/category=fashion/)
    await expect(page).toHaveURL(/condition=like-new/)
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText(`Skórzana torba ${token} czarna`)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(cards).toHaveCount(1)
    // Category and condition: two active filters, read out with the button. Chromium puts
    // a space before the comma (the label and the hidden count are separate nodes).
    await expect(loc.filtersButton(page)).toHaveAccessibleName(/^Filtry ?, 2 aktywne$/)
  })
})

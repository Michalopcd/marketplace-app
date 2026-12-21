import { randomUUID } from 'node:crypto'
import { favoriteIdsOf } from './emulator'
import { logIn } from './fixtures/auth'
import { expect, makeJpeg, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Sprint 5 end-to-end flows (Issue #60) that cross the features of #54–#59.
 * Each test uses its own accounts; their teardown removes only their profile,
 * listings, photos and favorites, never other data in the emulator.
 */
test.describe('Sprint 5 flows (Issue #60)', () => {
  test('edits the profile, then adds a favorite on a card, sees it on FAVORITES and removes it', async ({
    page,
    ownListing,
    otherUser,
    consoleErrors,
  }) => {
    const name = `Ola ${randomUUID().slice(0, 4)}`
    await logIn(page, otherUser)

    // Profile edit (#57): the header follows the new name.
    await page.goto('/profile/edit')
    await expect(page.getByRole('heading', { level: 1, name: 'Edytuj profil' })).toBeVisible()
    await page.getByLabel('Imię').fill(name)
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(loc.profileCard(page, name)).toBeVisible()
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${name}`)

    // Favorite on a MARKETPLACE card (#59), saved in Firestore (#58).
    await page.goto(`/marketplace?query=${encodeURIComponent(ownListing.title)}`)
    const heart = page.getByRole('button', { name: `Ulubione: ${ownListing.title}` })
    await heart.click()
    await expect(heart).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([ownListing.id])

    // FAVORITES lists it; removing it empties the page.
    await page.getByRole('banner').getByRole('link', { name: 'Ulubione' }).click()
    await expect(page).toHaveURL(/\/favorites$/)
    await expect(page.getByRole('heading', { name: ownListing.title })).toBeVisible()
    await page.getByRole('button', { name: `Ulubione: ${ownListing.title}` }).click()
    await expect(page.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeVisible()
    await expect(page.getByText(`Usunięto z ulubionych: ${ownListing.title}.`)).toBeAttached()
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([])
    expect(consoleErrors).toEqual([])
  })

  test('a listing created in a second browser context appears on an open MARKETPLACE without a reload', async ({
    browser,
    page,
    registeredUser,
    consoleErrors,
  }) => {
    const token = `ctx${randomUUID().slice(0, 6)}`
    const title = `Krzesło ${token}`

    // Buyer (guest) keeps MARKETPLACE open, searching for the token only this test uses.
    await page.goto(`/marketplace?query=${token}`)
    await expect(loc.resultsRegion(page).getByRole('heading', { name: /^(Brak wyników|Jeszcze nic tu nie ma)$/ })).toBeVisible()

    // Seller publishes through the real form in another context (own session and Firestore client).
    const sellerContext = await browser.newContext()
    try {
      const seller = await sellerContext.newPage()
      await logIn(seller, registeredUser)
      await seller.goto('/listing/create')
      await loc.photoInput(seller).setInputFiles({
        name: 'krzeslo.jpg',
        mimeType: 'image/jpeg',
        buffer: await makeJpeg(seller, 1200, 900),
      })
      await expect(seller.getByText('Przetwarzanie…')).toHaveCount(0)
      await loc.titleInput(seller).fill(title)
      await loc.descriptionInput(seller).fill('Solidne krzesło z litego drewna, stabilne i czyste.')
      await loc.priceInput(seller).fill('80')
      await loc.categorySelect(seller).selectOption({ label: 'Dom' })
      await loc.conditionSelect(seller).selectOption({ label: 'Dobry' })
      await loc.publish(seller).click()
      await expect(seller).toHaveURL(/\/product\/[A-Za-z0-9]+$/)
    } finally {
      await sellerContext.close()
    }

    // The buyer's page follows the listener (#54): one new card, no reload.
    await expect(loc.productCards(page)).toHaveCount(1)
    await expect(loc.productCards(page).first()).toContainText(title)
    expect(consoleErrors).toEqual([])
  })
})

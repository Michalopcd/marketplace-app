import { filesOf, getDocument } from './emulator'
import { logIn } from './fixtures/auth'
import { expect, makeJpeg, photosOf, storedPhoto, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * The owner's actions on the emulators (Issue #41, US-4.9 scenarios 3, 4, 5, 7).
 * `ownListing` is written through the SDK as `registeredUser`, so the
 * Security Rules apply; teardown removes only that account's data.
 */
test.describe('Owner actions', () => {
  test('edits the title and photo order; a removed photo leaves Storage', async ({
    page,
    registeredUser,
    ownListing,
    consoleErrors,
  }) => {
    const [first, second] = ownListing.images
    await logIn(page, registeredUser)
    await page.goto(`/product/${ownListing.id}`)
    await loc.editLink(page).click()

    await expect(page).toHaveURL(new RegExp(`/listing/${ownListing.id}/edit$`))
    await expect(loc.titleInput(page)).toHaveValue(ownListing.title)

    await loc.titleInput(page).fill('Lampa biurkowa, mosiądz')
    // Add a new photo (third), drop the first one, then make the new one the main photo.
    await loc.photoInput(page).setInputFiles({
      name: 'nowe.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeJpeg(page, 1600, 1200),
    })
    await expect(page.getByRole('button', { name: 'Usuń: zdjęcie 3' })).toBeVisible()
    await expect(page.getByText('Przetwarzanie…')).toHaveCount(0)
    await page.getByRole('button', { name: 'Usuń: zdjęcie 1' }).click()
    await page.getByRole('button', { name: 'Przesuń w górę: zdjęcie 2' }).click()
    await loc.saveChanges(page).click()

    await expect(page).toHaveURL(new RegExp(`/product/${ownListing.id}$`))
    await expect(page.getByRole('heading', { name: 'Lampa biurkowa, mosiądz', level: 1 })).toBeVisible()
    // Toast after saving (Issue #76), in the polite live region.
    await expect(
      page.locator('[aria-live="polite"]').getByText('Zmiany w ogłoszeniu zostały zapisane'),
    ).toBeVisible()

    const listing = await getDocument('listings', ownListing.id)
    expect(listing).toMatchObject({ title: 'Lampa biurkowa, mosiądz', userId: registeredUser.localId })
    const photos = photosOf(listing)
    expect(photos).toHaveLength(2)
    // The order from the form: the new photo is the main one, the kept one second.
    expect([first.id, second.id]).not.toContain(photos[0].id)
    expect(photos[1]).toEqual(second)
    expect(await storedPhoto(photos[0].path)).toMatchObject({ contentType: 'image/webp', width: 1200, height: 900 })

    // The removed photo and its thumbnail are gone; nothing else is.
    expect(await filesOf(registeredUser.localId)).toEqual(
      [photos[0].path, photos[0].thumbPath, second.path, second.thumbPath].sort(),
    )
    expect(consoleErrors).toEqual([])
  })

  test('marks the listing sold and back with the keyboard; buyers see the badge', async ({
    page,
    registeredUser,
    ownListing,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto(`/product/${ownListing.id}`)

    await loc.markSold(page).focus()
    await page.keyboard.press('Enter')
    await expect(loc.markAvailable(page)).toBeVisible()
    // Focus stays on the toggle, so a keyboard user can undo straight away.
    await expect(loc.markAvailable(page)).toBeFocused()
    await expect(loc.gallery(page).getByText('Sprzedane', { exact: true })).toBeVisible()
    await expect.poll(async () => (await getDocument('listings', ownListing.id))?.isSold).toBe(true)

    await page.reload()
    await expect(loc.markAvailable(page)).toBeVisible()

    await loc.markAvailable(page).focus()
    await page.keyboard.press('Enter')
    await expect(loc.markSold(page)).toBeFocused()
    await expect(loc.gallery(page).getByText('Sprzedane', { exact: true })).toHaveCount(0)
    await expect.poll(async () => (await getDocument('listings', ownListing.id))?.isSold).toBe(false)
    expect(consoleErrors).toEqual([])
  })

  test('deletes after confirmation: no document, no files, a notice on the account page', async ({
    page,
    registeredUser,
    ownListing,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto(`/product/${ownListing.id}`)

    // Escape closes the dialog without deleting and gives focus back.
    await loc.deleteListing(page).click()
    await expect(loc.deleteDialog(page)).toContainText(ownListing.title)
    await page.keyboard.press('Escape')
    await expect(loc.deleteDialog(page)).toHaveCount(0)
    await expect(loc.deleteListing(page)).toBeFocused()
    expect(await getDocument('listings', ownListing.id)).not.toBeNull()

    await loc.deleteListing(page).click()
    await loc.confirmDelete(page).click()

    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.getByRole('status').filter({ hasText: 'Ogłoszenie zostało usunięte' })).toBeVisible()
    expect(await getDocument('listings', ownListing.id)).toBeNull()
    expect(await filesOf(registeredUser.localId)).toEqual([])

    await page.goto(`/product/${ownListing.id}`)
    await expect(loc.notFoundHeading(page)).toBeVisible()
    expect(consoleErrors).toEqual([])
  })

  test('another user sees buyer actions only and cannot open the edit page', async ({
    page,
    ownListing,
    otherUser,
    consoleErrors,
  }) => {
    await logIn(page, otherUser)
    await page.goto(`/product/${ownListing.id}`)

    await expect(page.getByRole('heading', { name: ownListing.title, level: 1 })).toBeVisible()
    await expect(loc.buyNow(page)).toBeVisible()
    await expect(loc.ownerCard(page)).toHaveCount(0)
    await expect(loc.editLink(page)).toHaveCount(0)
    await expect(loc.deleteListing(page)).toHaveCount(0)
    await expect(loc.markSold(page)).toHaveCount(0)

    await page.goto(`/listing/${ownListing.id}/edit`)
    await expect(loc.notFoundHeading(page)).toBeVisible()
    await expect(loc.titleInput(page)).toHaveCount(0)

    // Nothing changed for the owner.
    const listing = await getDocument('listings', ownListing.id)
    expect(listing).toMatchObject({ title: ownListing.title, isSold: false })
    expect(photosOf(listing)).toEqual(ownListing.images)
    expect(consoleErrors).toEqual([])
  })
})

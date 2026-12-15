import type { Page } from '@playwright/test'
import { filesOf, getDocument } from './emulator'
import { logIn } from './fixtures/auth'
import { expect, makeJpeg, photosOf, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Scenario 9 (Issue #41, US-4.9): creating and deleting a listing at 375×812.
 * Matched only by the `mobile` Playwright project (`mobile\.spec`).
 */
async function expectNoSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

test.describe('Listing on a phone', () => {
  test('creates a listing and deletes it from the bottom-sheet dialog', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/listing/create')
    await expect(page.getByRole('heading', { name: 'Dodaj ogłoszenie', level: 1 })).toBeVisible()
    await expectNoSideScroll(page)

    await loc.photoInput(page).setInputFiles({
      name: 'telefon.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeJpeg(page, 1200, 1600),
    })
    await expect(page.getByRole('button', { name: 'Usuń: zdjęcie 1' })).toBeVisible()
    await expect(page.getByText('Przetwarzanie…')).toHaveCount(0)
    // Tile buttons stay at least 44 px for a finger.
    const removeBox = await page.getByRole('button', { name: 'Usuń: zdjęcie 1' }).boundingBox()
    expect(removeBox?.width).toBeGreaterThanOrEqual(44)
    expect(removeBox?.height).toBeGreaterThanOrEqual(44)

    await loc.titleInput(page).fill('Rower dziecięcy 16 cali')
    await loc.descriptionInput(page).fill('Rower z bocznymi kółkami, nowe opony, mały ślad na ramie.')
    await loc.priceInput(page).fill('210')
    await loc.categorySelect(page).selectOption({ label: 'Sport' })
    await loc.conditionSelect(page).selectOption({ label: 'Dobry' })
    await expectNoSideScroll(page)
    await loc.publish(page).click()

    await expect(page).toHaveURL(/\/product\/[A-Za-z0-9]+$/)
    const listingId = new URL(page.url()).pathname.split('/').pop() ?? ''
    expect(photosOf(await getDocument('listings', listingId))).toHaveLength(1)
    await expect(loc.ownerCard(page)).toBeVisible()
    await expectNoSideScroll(page)

    await loc.deleteListing(page).click()
    const dialog = loc.deleteDialog(page)
    await expect(dialog).toBeVisible()
    // A bottom sheet: full width, anchored to the bottom of the screen.
    const viewport = page.viewportSize()
    const box = await dialog.boundingBox()
    expect(box && viewport && Math.round(box.y + box.height)).toBe(viewport?.height)
    expect(box && viewport && Math.round(box.width)).toBe(viewport?.width)

    await loc.confirmDelete(page).click()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.getByRole('status').filter({ hasText: 'Ogłoszenie zostało usunięte' })).toBeVisible()
    expect(await getDocument('listings', listingId)).toBeNull()
    expect(await filesOf(registeredUser.localId)).toEqual([])
    expect(consoleErrors).toEqual([])
  })
})

import { randomUUID } from 'node:crypto'
import { filesOf, getDocument } from './emulator'
import { logIn } from './fixtures/auth'
import type { Page } from '@playwright/test'
import { createListingAs, expect, makeJpeg, test, updateListingAs } from './fixtures/listings'
import { loc } from './helpers'

/**
 * PROFILE and EDIT PROFILE on the emulators (Issue #57). `registeredUser` and
 * `ownListing` are written through the SDK, so the Security Rules apply; the
 * fixtures' teardown removes only that account's profile, listings and files.
 */
test.describe('Profile', () => {
  test('edits the name, location, bio and photo; the header and seller card follow', async ({
    page,
    registeredUser,
    ownListing,
    consoleErrors,
  }) => {
    const name = `Ania ${randomUUID().slice(0, 4)}`
    await logIn(page, registeredUser)
    await page.goto('/profile')
    await loc.profileCard(page, registeredUser.displayName).getByRole('link', { name: 'Edytuj profil' }).click()

    await expect(page).toHaveURL(/\/profile\/edit$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Edytuj profil' })).toBeVisible()
    await page.getByLabel('Imię').fill(name)
    await page.getByLabel(/^Lokalizacja/).fill('Gdańsk')
    await page.getByLabel(/^O mnie/).fill('Oddaję rzeczy w dobre ręce.')
    await page.getByLabel('Dodaj zdjęcie', { exact: true }).setInputFiles({
      name: 'ja.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeJpeg(page, 1200, 900),
    })
    // D4: only a local preview until "Zapisz zmiany".
    await expect(page.getByRole('img', { name: 'Podgląd nowego zdjęcia' })).toBeVisible()
    expect((await filesOf(registeredUser.localId)).filter((f) => f.includes('/avatar/'))).toEqual([])

    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()

    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.getByRole('status').first()).toHaveText('Zapisano zmiany w profilu.')
    const card = loc.profileCard(page, name)
    await expect(card).toContainText('Gdańsk')
    await expect(card).toContainText('Oddaję rzeczy w dobre ręce.')
    await expect(card.getByRole('img', { name: `Zdjęcie profilowe: ${name}` }).locator('img')).toHaveAttribute(
      'src',
      /\/users%2F[^%]+%2Favatar%2F/,
    )
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${name}`)

    // Firestore and Storage: the URL points at the one stored photo.
    const profile = await getDocument('users', registeredUser.localId)
    expect(profile).toMatchObject({ name, location: 'Gdańsk', bio: 'Oddaję rzeczy w dobre ręce.' })
    const avatars = (await filesOf(registeredUser.localId)).filter((f) => f.includes('/avatar/'))
    expect(avatars).toHaveLength(1)

    // The seller card shows the new public profile.
    await page.goto(`/product/${ownListing.id}`)
    await expect(page.getByRole('main')).toContainText(name)

    // A reload keeps the name in the header (Firebase Auth displayName, D3).
    await page.reload()
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${name}`)
    expect(consoleErrors).toEqual([])
  })

  test('removes the photo and leaves no file in Storage', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile/edit')
    await page.getByLabel('Dodaj zdjęcie', { exact: true }).setInputFiles({
      name: 'ja.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeJpeg(page, 600, 600),
    })
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    await expect(page).toHaveURL(/\/profile$/)

    await page.goto('/profile/edit')
    await page.getByRole('button', { name: 'Usuń zdjęcie' }).click()
    await expect(page.getByText('Zdjęcie zostanie usunięte po kliknięciu „Zapisz zmiany”')).toBeVisible()
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()

    await expect(page).toHaveURL(/\/profile$/)
    await expect.poll(() => getDocument('users', registeredUser.localId)).toMatchObject({ avatarUrl: null })
    expect((await filesOf(registeredUser.localId)).filter((f) => f.includes('/avatar/'))).toEqual([])
  })

  test('shows validation errors and saves nothing', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile/edit')
    await page.getByLabel('Imię').fill('A')
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()

    const summary = page.getByRole('main').getByRole('alert')
    await expect(summary).toContainText('Popraw 1 pole, aby zapisać zmiany:')
    await expect(page.getByLabel('Imię')).toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL(/\/profile\/edit$/)
    await expect.poll(() => getDocument('users', registeredUser.localId)).toMatchObject({
      name: registeredUser.displayName,
    })
  })

  test('"Moje ogłoszenia" follow Firestore live: new, sold and edit link', async ({
    page,
    registeredUser,
    ownListing,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile')
    const mine = loc.myListings(page)
    await expect(mine.getByRole('link', { name: ownListing.title, exact: true })).toBeVisible()

    // A listing added elsewhere shows without a reload.
    const added = await createListingAs(registeredUser, `Rower miejski ${randomUUID().slice(0, 6)}`)
    await expect(mine.getByRole('link', { name: added.title, exact: true })).toBeVisible()

    // Sold elsewhere: it moves from "Aktywne" to "Sprzedane".
    await updateListingAs(registeredUser, added.id, { isSold: true })
    await expect(mine.getByRole('link', { name: added.title, exact: true })).toHaveCount(0)
    await mine.getByRole('button', { name: /^Sprzedane/ }).click()
    await expect(page).toHaveURL(/pokaz=sprzedane/)
    await expect(mine.getByRole('link', { name: added.title, exact: true })).toBeVisible()

    // "Edytuj" opens the Sprint 4 edit page.
    await mine.getByRole('button', { name: /^Aktywne/ }).click()
    await mine.getByRole('link', { name: `Edytuj ogłoszenie: ${ownListing.title}` }).click()
    await expect(page).toHaveURL(new RegExp(`/listing/${ownListing.id}/edit$`))
    expect(consoleErrors).toEqual([])
  })

  test('marks a listing sold and back from "Moje ogłoszenia"; it moves between the groups', async ({
    page,
    registeredUser,
    ownListing,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile')
    const mine = loc.myListings(page)

    await mine.getByRole('button', { name: `Oznacz jako sprzedane: ${ownListing.title}` }).click()

    await expect(mine.getByRole('link', { name: ownListing.title, exact: true })).toHaveCount(0)
    await expect(mine.getByRole('button', { name: 'Sprzedane (1)' })).toBeVisible()
    await expect.poll(async () => (await getDocument('listings', ownListing.id))?.isSold).toBe(true)

    await mine.getByRole('button', { name: 'Sprzedane (1)' }).click()
    await mine.getByRole('button', { name: `Przywróć do sprzedaży: ${ownListing.title}` }).click()

    await expect(mine.getByRole('link', { name: ownListing.title, exact: true })).toHaveCount(0)
    await expect(mine.getByRole('button', { name: 'Aktywne (1)' })).toBeVisible()
    await expect.poll(async () => (await getDocument('listings', ownListing.id))?.isSold).toBe(false)
    expect(consoleErrors).toEqual([])
  })
})

/**
 * On a phone the header sticks to the top (code review #57): a field focused
 * after a failed save, or reached from the error summary, must not end up with
 * its label hidden under it.
 */
test.describe('Profile form on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  async function expectLabelBelowHeader(page: Page, label: string): Promise<void> {
    const header = await page.getByRole('banner').boundingBox()
    const labelBox = await page.locator('label', { hasText: new RegExp(`^${label}`) }).boundingBox()
    expect(header).not.toBeNull()
    expect(labelBox).not.toBeNull()
    expect(labelBox?.y ?? 0).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0))
  }

  test('keeps the label of the invalid field visible under the sticky header', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile/edit')
    await page.getByLabel('Imię').fill('A')

    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    await expect(page.getByLabel('Imię')).toBeFocused()
    await expectLabelBelowHeader(page, 'Imię')

    // The same after following the link in the error summary.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await page.getByRole('main').getByRole('alert').getByRole('link').first().click()
    await expectLabelBelowHeader(page, 'Imię')
  })
})


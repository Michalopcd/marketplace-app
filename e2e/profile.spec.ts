import { randomUUID } from 'node:crypto'
import { authPhotoUrlOf, avatarOf, filesOf, getDocument } from './emulator'
import { logIn } from './fixtures/auth'
import type { Browser, Page } from '@playwright/test'
import { createListingAs, expect, makeJpeg, test, updateListingAs } from './fixtures/listings'
import { loc } from './helpers'

/** Reads of profile photos this page asks Firestore for from now on (Issue #84). */
function countPhotoReads(page: Page): () => number {
  let reads = 0
  page.on('request', (request) => {
    const body = decodeURIComponent((request.postData() ?? '').replaceAll('+', ' '))
    reads += body.match(/"addTarget":\{"documents":\{"documents":\["[^"]*\/avatar\/photo"/g)?.length ?? 0
  })
  return () => reads
}

async function asGuest(browser: Browser, run: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext()
  try {
    await run(await context.newPage())
  } finally {
    await context.close()
  }
}

/** A PNG of random pixels. */
async function makeNoisePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 600
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    const image = context.createImageData(canvas.width, canvas.height)
    for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : Math.random() * 256
    context.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

const photoIn = (scope: ReturnType<Page['locator']>) => scope.locator('img[src^="blob:"]')
/** The browser has really decoded the picture. */
const expectShown = (image: ReturnType<Page['locator']>) =>
  expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0)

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
    expect(await avatarOf(registeredUser.localId)).toBeNull()

    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()

    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.getByRole('status').first()).toHaveText('Zapisano zmiany w profilu.')
    const card = loc.profileCard(page, name)
    await expect(card).toContainText('Gdańsk')
    await expect(card).toContainText('Oddaję rzeczy w dobre ręce.')
    await expectShown(photoIn(card.getByRole('img', { name: `Zdjęcie profilowe: ${name}` })))
    await expectShown(photoIn(page.getByRole('banner')).first())
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${name}`)

    // Firestore: the address points at the photo saved next to the profile; Storage is not used.
    const profile = await getDocument('users', registeredUser.localId)
    expect(profile).toMatchObject({ name, location: 'Gdańsk', bio: 'Oddaję rzeczy w dobre ręce.' })
    expect(profile?.avatarUrl).toMatch(new RegExp(`^firestore:users/${registeredUser.localId}/avatar/photo\\?v=[0-9a-f-]{36}$`))
    const saved = await avatarOf(registeredUser.localId)
    expect(saved?.length).toBeGreaterThan(100)
    expect(saved?.length).toBeLessThanOrEqual(60_000)
    expect((await filesOf(registeredUser.localId)).filter((f) => f.includes('/avatar/'))).toEqual([])

    // The seller card shows the new public profile.
    await page.goto(`/product/${ownListing.id}`)
    await expect(page.getByRole('main')).toContainText(name)
    await expectShown(photoIn(page.getByRole('region', { name: 'Sprzedający' })))

    // A reload keeps the name in the header (Firebase Auth displayName, D3).
    await page.reload()
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${name}`)
    expect(consoleErrors).toEqual([])
  })

  test('a photo costs one read per page load, and none when the user has just saved it', async ({
    page,
    browser,
    registeredUser,
    ownListing,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile/edit')
    const readsAfterSaving = countPhotoReads(page)
    // Noise is the hardest to compress: the saved photo must still fit in 60 kB.
    await page.getByLabel('Dodaj zdjęcie', { exact: true }).setInputFiles({
      name: 'ja.png',
      mimeType: 'image/png',
      buffer: await makeNoisePng(page),
    })
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    const own = loc.profileCard(page, registeredUser.displayName)
    await expectShown(photoIn(own))
    expect(readsAfterSaving()).toBe(0)
    expect((await avatarOf(registeredUser.localId))?.length).toBeLessThanOrEqual(60_000)

    // Header, PROFILE, EDIT PROFILE and back: the same picture, read once.
    const reads = countPhotoReads(page)
    await page.reload()
    await expectShown(photoIn(own))
    await own.getByRole('link', { name: 'Edytuj profil' }).click()
    await expectShown(photoIn(page.getByRole('main')))
    await page.goBack()
    await expectShown(photoIn(own))
    await expectShown(photoIn(page.getByRole('banner')).first())
    expect(reads()).toBe(1)

    await asGuest(browser, async (guest) => {
      const guestReads = countPhotoReads(guest)
      await guest.goto('/marketplace')
      await expect(guest.getByRole('link', { name: ownListing.title, exact: true })).toBeVisible()
      expect(guestReads()).toBe(0)
      await guest.goto(`/product/${ownListing.id}`)
      await expectShown(photoIn(guest.getByRole('region', { name: 'Sprzedający' })))
      expect(guestReads()).toBe(1)
    })
  })

  test('after signing in again the header takes the photo from the profile, not from Firebase Auth', async ({
    page,
    browser,
    registeredUser,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile/edit')
    await page.getByLabel('Dodaj zdjęcie', { exact: true }).setInputFiles({
      name: 'ja.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeJpeg(page, 600, 600),
    })
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    const header = photoIn(page.getByRole('banner')).first()
    await expectShown(header)
    expect(await authPhotoUrlOf(registeredUser.localId)).toBeNull()

    await loc.accountButton(page).click()
    await loc.logoutButton(page).click()
    await expect(header).toHaveCount(0)
    await logIn(page, registeredUser)
    await expectShown(header)

    // Another browser knows only what the server has.
    await asGuest(browser, async (other) => {
      await logIn(other, registeredUser)
      await other.goto('/marketplace')
      await expectShown(photoIn(other.getByRole('banner')).first())
    })
  })

  test('a lost connection keeps the old state; a lost answer counts as saved', async ({ page, registeredUser }) => {
    const COMMIT = /\/documents:commit/
    await logIn(page, registeredUser)
    await page.goto('/profile/edit')
    await page.getByLabel('Dodaj zdjęcie', { exact: true }).setInputFiles({
      name: 'ja.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeJpeg(page, 600, 600),
    })

    await page.route(COMMIT, (route) => route.abort('connectionfailed'))
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    // Firestore tries 5 times, waiting longer before each, about 8 s in all.
    await expect(page.getByRole('main').getByRole('alert')).toContainText('zdjęci', { timeout: 20_000 })
    expect(await avatarOf(registeredUser.localId)).toBeNull()
    expect(await getDocument('users', registeredUser.localId)).toMatchObject({ avatarUrl: null })
    await page.unroute(COMMIT)

    // The server saves every attempt, but none of its answers arrives.
    await page.route(COMMIT, async (route) => {
      await route.fetch()
      await route.abort('connectionfailed')
    })
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click()
    await expect(page).toHaveURL(/\/profile$/, { timeout: 20_000 })
    await expectShown(photoIn(loc.profileCard(page, registeredUser.displayName)))
    expect(await avatarOf(registeredUser.localId)).not.toBeNull()
  })

  test('removes the photo and leaves nothing of it in Firestore', async ({ page, registeredUser }) => {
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
    expect(await avatarOf(registeredUser.localId)).toBeNull()
    await expect(photoIn(page.locator('body'))).toHaveCount(0)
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


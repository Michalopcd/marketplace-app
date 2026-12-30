import { findAccountId, filesOf, getDocument, listingIdsOf } from './emulator'
import { logIn, submitLogin } from './fixtures/auth'
import {
  expect,
  heicFile,
  makeJpeg,
  oversizedJpeg,
  photosOf,
  storedPhoto,
  test,
  withExif,
} from './fixtures/listings'
import { loc } from './helpers'

/**
 * Creating a listing on the three emulators (Issue #41, US-4.9 scenarios 1, 2, 6).
 * Each test has its own account; its teardown removes the account's profile,
 * listings and files, and nothing else.
 */
test.describe('Create listing', () => {
  test('publishes two photos as WebP in both sizes, with no EXIF or GPS, and opens the listing', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/listing/create')
    await expect(page.getByRole('heading', { name: 'Dodaj ogłoszenie', level: 1 })).toBeVisible()

    // A phone photo of each orientation, with EXIF (description and GPS) inside.
    const landscape = withExif(await makeJpeg(page, 1600, 1200))
    const portrait = withExif(await makeJpeg(page, 1200, 1600))
    await loc.photoInput(page).setInputFiles([
      { name: 'poziome.jpg', mimeType: 'image/jpeg', buffer: landscape },
      { name: 'pionowe.jpg', mimeType: 'image/jpeg', buffer: portrait },
    ])
    await expect(page.getByRole('button', { name: 'Usuń: zdjęcie 2' })).toBeVisible()
    await expect(page.getByText('Przetwarzanie…')).toHaveCount(0)

    await loc.titleInput(page).fill('Fotel z giętego drewna')
    await loc.descriptionInput(page).fill('Wygodny fotel, drobne ślady użytkowania na podłokietniku.')
    await loc.priceInput(page).fill('149,99')
    await loc.categorySelect(page).selectOption({ label: 'Dom' })
    await loc.conditionSelect(page).selectOption({ label: 'Dobry' })
    await loc.publish(page).click()

    await expect(page).toHaveURL(/\/product\/[A-Za-z0-9]+$/)
    await expect(page.getByRole('heading', { name: 'Fotel z giętego drewna', level: 1 })).toBeVisible()
    await expect(loc.ownerCard(page)).toBeVisible()
    // Toast after publishing (Issue #76), in the polite live region.
    await expect(
      page.locator('[aria-live="polite"]').getByText('Ogłoszenie zostało opublikowane'),
    ).toBeVisible()

    const listingId = new URL(page.url()).pathname.split('/').pop() ?? ''
    const listing = await getDocument('listings', listingId)
    expect(listing).toMatchObject({
      userId: registeredUser.localId,
      title: 'Fotel z giętego drewna',
      price: 149.99,
      category: 'home',
      condition: 'good',
      isSold: false,
    })
    expect(listing?.searchTokens).toEqual(expect.arrayContaining(['fotel', 'drewn', '=drewn']))
    expect(listing).not.toHaveProperty('subcategory')
    expect(listing).not.toHaveProperty('size')

    const photos = photosOf(listing)
    expect(photos).toHaveLength(2)

    // Fitted into 1200×900 and 400×300, never cropped: the ratio of each source stays.
    const expected = [
      { main: [1200, 900], thumb: [400, 300] },
      { main: [675, 900], thumb: [225, 300] },
    ]
    for (const [index, photo] of photos.entries()) {
      const main = await storedPhoto(photo.path)
      const thumb = await storedPhoto(photo.thumbPath)
      for (const file of [main, thumb]) {
        expect(file.contentType).toBe('image/webp')
        expect(file.chunks).not.toContain('EXIF')
        expect(file.chunks).not.toContain('XMP ')
        expect(file.carriesExif).toBe(false)
      }
      expect([main.width, main.height]).toEqual(expected[index].main)
      expect([thumb.width, thumb.height]).toEqual(expected[index].thumb)
      // The document describes the main file as stored.
      expect([photo.width, photo.height]).toEqual(expected[index].main)
      expect(photo.thumbPath).toBe(photo.path.replace(/\.webp$/, '_thumb.webp'))
    }

    // Exactly these four files, all under this listing.
    expect(await filesOf(registeredUser.localId)).toEqual(
      photos.flatMap((photo) => [photo.path, photo.thumbPath]).sort(),
    )
    expect(consoleErrors).toEqual([])
  })

  test('shows every validation error, focuses the first field and writes nothing', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    await logIn(page, registeredUser)
    await page.goto('/listing/create')

    await loc.publish(page).click()
    await expect(page.getByText('Podaj tytuł ogłoszenia.')).toBeVisible()
    await expect(page.getByText('Podaj opis ogłoszenia.')).toBeVisible()
    await expect(page.getByText('Podaj cenę.')).toBeVisible()
    await expect(page.getByText('Wybierz kategorię.')).toBeVisible()
    await expect(page.getByText('Wybierz stan przedmiotu.')).toBeVisible()
    await expect(page.getByText('Dodaj co najmniej 1 zdjęcie.')).toBeVisible()
    await expect(loc.titleInput(page)).toBeFocused()

    // Limits from D4.
    await loc.titleInput(page).fill('ab')
    await loc.descriptionInput(page).fill('za krótki')
    await loc.priceInput(page).fill('12,555')
    await loc.publish(page).click()
    await expect(page.getByText('Tytuł musi mieć co najmniej 3 znaki.')).toBeVisible()
    await expect(page.getByText('Opis musi mieć co najmniej 10 znaków.')).toBeVisible()
    await expect(page.getByText('Cena może mieć maksymalnie 2 miejsca po przecinku.')).toBeVisible()

    await loc.priceInput(page).fill('1000000')
    await loc.publish(page).click()
    await expect(page.getByText('Cena nie może przekraczać 999 999,99 zł.')).toBeVisible()

    // Moda needs a subcategory. The schema checks it once the other fields
    // are valid (a Zod rule on the whole object), so those are filled first.
    await loc.titleInput(page).fill('Sukienka lniana')
    await loc.descriptionInput(page).fill('Lniana sukienka midi, noszona dwa razy.')
    await loc.priceInput(page).fill('89,50')
    await loc.conditionSelect(page).selectOption({ label: 'Jak nowy' })
    await loc.categorySelect(page).selectOption({ label: 'Moda' })
    await loc.publish(page).click()
    await expect(page.getByText('Wybierz podkategorię dla Mody.')).toBeVisible()
    await loc.subcategorySelect(page).selectOption({ label: 'Kobiety' })
    await expect(page.getByText('Wybierz podkategorię dla Mody.')).toHaveCount(0)

    // An HEIC photo and a file over 5 MB are refused before any upload.
    await loc.photoInput(page).setInputFiles([
      { name: 'telefon.heic', mimeType: 'image/heic', buffer: heicFile() },
      { name: 'ogromne.jpg', mimeType: 'image/jpeg', buffer: oversizedJpeg() },
    ])
    const refusals = page.getByRole('alert').filter({ hasText: 'telefon.heic' })
    await expect(refusals).toContainText('Ten format nie jest obsługiwany. Użyj JPG, PNG lub WebP.')
    await expect(refusals).toContainText('ogromne.jpg')
    await expect(refusals).toContainText('Plik przekracza limit 5 MB.')
    await expect(page.getByText('Przetwarzanie…')).toHaveCount(0)

    // Refused photos block publishing until they are removed (Issue #38).
    await expect(loc.publish(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Usuń zdjęcia z błędami' })).toBeDisabled()
    await page.getByRole('button', { name: 'Usuń: zdjęcie 2' }).click()
    await page.getByRole('button', { name: 'Usuń: zdjęcie 1' }).click()
    await loc.publish(page).click()
    await expect(page.getByText('Dodaj co najmniej 1 zdjęcie.')).toBeVisible()
    await expect(page).toHaveURL(/\/listing\/create$/)
    expect(await listingIdsOf(registeredUser.localId)).toEqual([])
    expect(await filesOf(registeredUser.localId)).toEqual([])
    expect(consoleErrors).toEqual([])
  })

  test('sends a guest to login and back to the form', async ({ page, registeredUser }) => {
    await page.goto('/listing/create')

    await expect(page).toHaveURL(/\/auth\/login$/)
    await submitLogin(page, registeredUser)

    await expect(page).toHaveURL(/\/listing\/create$/)
    await expect(page.getByRole('heading', { name: 'Dodaj ogłoszenie', level: 1 })).toBeVisible()
    await expect(loc.publish(page)).toBeEnabled()
    // The profile the form needs was created on sign-in (Issue #35).
    await expect.poll(async () => getDocument('users', (await findAccountId(registeredUser.email)) ?? '')).not.toBeNull()
  })
})

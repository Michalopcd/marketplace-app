import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { createListingAs, createListingsAtOnceAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Issue #84 – MARKETPLACE downloads its results 20 at a time instead of the whole collection.
 * The emulator may hold other listings, so each test searches for its own token.
 */
const titles = (page: Page) => loc.productCards(page).getByRole('heading').allTextContents()
const searchOn = (page: Page) => page.getByRole('button', { name: 'Szukaj dalej' })

test.describe('Results page by page (Issue #84)', () => {
  test('Back from a listing shows the results without asking for them again', async ({ page, ownListing, consoleErrors }) => {
    // Every list query the page sends to Firestore.
    const queries: string[] = []
    page.on('request', (request) => {
      const body = decodeURIComponent((request.postData() ?? '').replaceAll('+', ' '))
      if (request.url().includes('/Listen/channel')) queries.push(...(body.match(/"structuredQuery"/g) ?? []))
    })
    await page.goto(`/marketplace?query=${encodeURIComponent(ownListing.title)}`, { waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(1)
    const asked = queries.length
    expect(asked).toBeGreaterThan(0)

    await loc.productCards(page).getByRole('link').first().click()
    await expect(page.getByRole('heading', { level: 1, name: ownListing.title })).toBeVisible()
    await page.goBack()
    await expect(loc.productCards(page)).toHaveCount(1)
    // A later answer proves that an earlier request would have been sent by now.
    await page.getByRole('banner').getByRole('link', { name: 'NÓW' }).first().click()
    await expect.poll(() => queries.length).toBeGreaterThan(asked)
    expect(queries).toHaveLength(asked + 1)
    expect(consoleErrors).toEqual([])
  })

  test('a listing added while browsing neither repeats nor hides another; refresh and Back keep the pages', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    test.setTimeout(120_000) // 45 listings with a photo each are created first.
    const token = `strona${randomUUID().slice(0, 6)}`
    const title = (n: number) => `Książka ${n} ${token}`
    await createListingsAtOnceAs(
      registeredUser,
      Array.from({ length: 45 }, (_, i) => ({ title: title(i + 1), fields: { category: 'other' as const, photos: 1, price: 101 + i } })),
    )
    const cheapestFirst = Array.from({ length: 45 }, (_, i) => title(i + 1))
    await page.goto(`/marketplace?query=${token}&sortBy=price-asc`, { waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(20)
    expect(await titles(page)).toEqual(cheapestFirst.slice(0, 20))

    await loc.loadMore(page).click()
    await expect(loc.productCards(page)).toHaveCount(40)
    await expect(loc.productCards(page).nth(20).getByRole('link').first()).toBeFocused()

    // Another person adds a listing: the cheapest one comes first, everything else stays once and in order.
    const added = `Nowa książka ${token}`
    await createListingAs(registeredUser, added, { category: 'other', photos: 1, price: 5 })
    await expect(loc.productCards(page).first()).toContainText(added)
    const all = [added, ...cheapestFirst]
    expect(await titles(page)).toEqual(all.slice(0, 40))

    await loc.loadMore(page).click()
    await expect(loc.productCards(page)).toHaveCount(46)
    expect(await titles(page)).toEqual(all)
    await expect(loc.loadMore(page)).not.toBeVisible()
    await expect(page).toHaveURL(/page=3/)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(46)
    expect(await titles(page)).toEqual(all)

    await page.goBack()
    await expect(page).toHaveURL(/page=2/)
    await expect(loc.productCards(page)).toHaveCount(40)
    expect(consoleErrors).toEqual([])
  })

  test('a rare search stops at 100 listings and goes on when asked', async ({ page, registeredUser, consoleErrors }) => {
    test.setTimeout(120_000) // 106 listings with a photo each are created first.
    const id = randomUUID().slice(0, 8)
    const common = `${id}czesty`
    // The server finds listings by the longest word; the second one is checked in the app.
    await createListingAs(registeredUser, `Rzadki ${common}`, { category: 'other', photos: 1 })
    await createListingsAtOnceAs(
      registeredUser,
      Array.from({ length: 105 }, (_, i) => ({
        title: `Zwykły ${i + 1} ${common}`,
        fields: { category: 'other' as const, photos: 1 },
      })),
    )
    // Searched on an open page: four queries one after another, without the start of the app.
    await page.goto('/marketplace', { waitUntil: 'domcontentloaded' })
    await expect(loc.productCards(page)).toHaveCount(20)
    await loc.searchBox(page).fill(`${common} rzadki`)
    await loc.searchBox(page).press('Enter')
    await expect(page).toHaveURL(/query=/)

    // 100 newer listings were checked: this is not "Brak wyników" yet.
    await expect(searchOn(page)).toBeVisible()
    await expect(loc.resultsRegion(page).getByText(/na razie nic nie pasuje/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Brak wyników' })).toHaveCount(0)
    await expect(loc.productCards(page)).toHaveCount(0)

    await searchOn(page).press('Enter')
    await expect(loc.productCards(page)).toHaveCount(1)
    await expect(loc.productCards(page).getByRole('link').first()).toBeFocused()
    await expect(searchOn(page)).toHaveCount(0)

    // Back from the listing shows what was found, without searching again.
    await loc.productCards(page).getByRole('link').first().click()
    await expect(page.getByRole('heading', { level: 1, name: `Rzadki ${common}` })).toBeVisible()
    await page.goBack()
    await expect(loc.productCards(page)).toHaveCount(1)
    expect(consoleErrors).toEqual([])
  })
})

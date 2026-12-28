import type { Page } from '@playwright/test'
import { logIn } from './fixtures/auth'
import { watchConsole } from './fixtures/console'
import { createListingAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * A clean console on every page (Issue #83): no errors, no warnings and no
 * uncaught exceptions. Vite serves the development build here, so React's own
 * warnings (keys, hydration, invalid props) count as well.
 */

/**
 * Opens each page, waits for its content and reports what it wrote to the console.
 * A message that comes after the check is not lost: it counts for the next page.
 */
async function expectCleanConsole(
  page: Page,
  problems: string[],
  pages: readonly { path: string; ready: () => Promise<void> }[],
) {
  for (const { path, ready } of pages) {
    await page.goto(path)
    await ready()
    expect.soft(problems.splice(0), `console on ${path}`).toEqual([])
  }
}

test.describe('Clean console on every page (Issue #83)', () => {
  test('the check itself: a lost Firestore connection on a page in use is reported', async ({ page }) => {
    const problems = await watchConsole(page, ['error', 'warning'])
    await page.goto('/auth/login')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const message = '@firebase/firestore: Firestore (13.4.0): Could not reach Cloud Firestore backend.'
    await page.evaluate((text) => console.error(text), message)
    await expect.poll(() => problems.filter((problem) => problem.includes(message)).length).toBe(1)
  })

  test('public pages', async ({ page, ownListing }) => {
    const problems = await watchConsole(page, ['error', 'warning'])
    const h1 = (name: string | RegExp) => () =>
      expect(page.getByRole('heading', { level: 1, name })).toBeVisible()

    await expectCleanConsole(page, problems, [
      { path: '/', ready: h1(/Daj rzeczom/) },
      { path: '/marketplace', ready: () => expect(loc.productCards(page).first()).toBeVisible() },
      { path: `/product/${ownListing.id}`, ready: h1(ownListing.title) },
      { path: '/product/nie-ma-takiego', ready: h1('Nie znaleziono ogłoszenia') },
      { path: '/auth/login', ready: h1('Zaloguj się') },
      { path: '/auth/register', ready: h1('Załóż konto') },
      { path: '/nie-ma-takiej-strony', ready: h1('Nie znaleziono strony') },
    ])
  })

  test('pages of a signed-in user', async ({ page, registeredUser }) => {
    const listing = await createListingAs(registeredUser, 'Lampa do kontroli konsoli')
    const problems = await watchConsole(page, ['error', 'warning'])
    await logIn(page, registeredUser)
    expect.soft(problems.splice(0), 'console while logging in').toEqual([])

    const h1 = (name: string) => () => expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expectCleanConsole(page, problems, [
      {
        path: '/profile',
        ready: () => expect(loc.myListings(page).getByRole('link', { name: listing.title, exact: true })).toBeVisible(),
      },
      { path: '/profile/edit', ready: h1('Edytuj profil') },
      { path: '/favorites', ready: h1('Ulubione') },
      { path: '/listing/create', ready: h1('Dodaj ogłoszenie') },
      { path: `/listing/${listing.id}/edit`, ready: () => expect(loc.titleInput(page)).toHaveValue(listing.title) },
    ])
  })
})

import type { Page } from '@playwright/test'
import { logIn, submitLogin } from './fixtures/auth'
import { expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Issue #84: the Firestore code is downloaded after the first render. These tests hold or
 * break that download and check what the user sees meanwhile and afterwards.
 */
const FIRESTORE_CODE = /\/src\/services\/firestore\/index\.ts/
/** A library the code above imports: Safari does not download it again without a reload. */
const FIRESTORE_LIBRARY = /\/deps\/firebase_firestore\.js/

const HELD = { waitUntil: 'domcontentloaded' } as const

/**
 * Holds the download until `release` is called; `requested` resolves when the page asks for it.
 * Open the page with `HELD`: Firefox fires `load` only after a running import has ended.
 */
async function holdFirestore(page: Page) {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  const requested = page.waitForRequest(FIRESTORE_CODE)
  await page.route(FIRESTORE_CODE, async (route) => {
    await released
    await route.continue()
  })
  return { release, requested }
}

test.describe('Firestore code downloaded after the first render (Issue #84)', () => {
  test('the page is usable while the code downloads, then shows the listings', async ({
    page,
    ownListing,
    consoleErrors,
  }) => {
    const firestore = await holdFirestore(page)
    await page.goto(`/marketplace?query=${encodeURIComponent(ownListing.title)}`, HELD)
    await firestore.requested

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(loc.resultsRegion(page).getByRole('status')).toHaveText('Ładowanie produktów…')
    // Another page opens too, and comes back to the same waiting list.
    await loc.headerLoginLink(page).click()
    await expect(loc.emailInput(page)).toBeVisible()
    await page.goBack()

    firestore.release()
    await expect(loc.productCards(page)).toHaveCount(1)
    expect(consoleErrors).toEqual([])
  })

  test('a failed download shows a Polish message, and "Spróbuj ponownie" recovers', async ({ page, ownListing }) => {
    await page.route(FIRESTORE_LIBRARY, (route) => route.abort())
    await page.goto(`/marketplace?query=${encodeURIComponent(ownListing.title)}`)

    const main = page.getByRole('main')
    await expect(main.getByText('Nie udało się pobrać części aplikacji. Sprawdź połączenie i spróbuj ponownie.')).toBeVisible()

    await page.unroute(FIRESTORE_LIBRARY)
    await main.getByRole('button', { name: 'Spróbuj ponownie' }).click()
    await expect(loc.productCards(page)).toHaveCount(1)
  })

  test('leaving the page while the code downloads shows no error meanwhile', async ({ page, consoleErrors }) => {
    // The page stays visible until the next one answers: report the message the moment it appears.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.body?.innerText.includes('Nie udało się pobrać części aplikacji')) {
          console.error('the error was shown')
        }
      }).observe(document, { subtree: true, childList: true })
    })
    const firestore = await holdFirestore(page)
    await page.goto('/marketplace', HELD)
    await firestore.requested
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await page.route('**/auth/login', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500))
      await route.continue()
    })
    await page.goto('/auth/login', HELD)
    await expect(loc.emailInput(page)).toBeVisible()
    expect(consoleErrors).toEqual([])
    firestore.release()
  })

  test('signing out while the code downloads leaves nothing of the account', async ({
    page,
    ownListing,
    otherUser,
    consoleErrors,
  }) => {
    await logIn(page, otherUser)
    const firestore = await holdFirestore(page)
    await page.goto('/', HELD)
    await firestore.requested

    await loc.accountButton(page).click()
    await loc.logoutButton(page).click()
    await expect(loc.headerLoginLink(page)).toBeVisible()

    firestore.release()
    // The same page, without a reload: the public listings arrive, for a guest.
    await expect(page.getByRole('link', { name: ownListing.title })).toBeVisible()
    await expect(page.getByRole('button', { name: `Ulubione: ${ownListing.title}` })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(loc.headerLoginLink(page)).toBeVisible()
    await expect(loc.accountButton(page)).toHaveCount(0)
    expect(consoleErrors).toEqual([])
  })

  test('signing in works while the code downloads, and the profile follows once it is there', async ({
    page,
    registeredUser,
    consoleErrors,
  }) => {
    const firestore = await holdFirestore(page)
    await page.goto('/auth/login', HELD)
    // LOGIN asks for the code in advance.
    await firestore.requested
    await submitLogin(page, registeredUser)
    await loc.accountButton(page).click()
    await loc.accountList(page).getByRole('link', { name: 'Moje konto' }).click()
    await expect(loc.profileHeading(page)).toBeVisible()
    await expect(loc.profileCard(page, registeredUser.displayName)).toHaveCount(0)

    firestore.release()
    await expect(loc.profileCard(page, registeredUser.displayName)).toBeVisible()
    expect(consoleErrors).toEqual([])
  })
})

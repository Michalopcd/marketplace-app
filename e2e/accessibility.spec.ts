import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import { favoriteIdsOf } from './emulator'
import { logIn } from './fixtures/auth'
import { createListingAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Accessibility audit (Issue #78): axe-core with the WCAG 2.0 and 2.1 A/AA rules
 * on every view at 375, 768 and 1440 px, also with drawers, dialogs, form errors
 * and toasts open. axe finds only part of the problems; keyboard and focus are
 * checked by hand-written steps in `keyboard.spec.ts`.
 */
const WIDTHS = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/**
 * Firefox 159 crashes when a script reads `ariaLabelledByElements` of some elements React
 * has made, and axe reads it (Issue #83; the app never does). Setting the same ids again
 * avoids the crash: the page stays as it was and every rule still runs.
 */
async function resetIdReferences(page: Page) {
  await page.evaluate(() => {
    const names = ['labelledby', 'describedby', 'controls', 'owns', 'details', 'errormessage', 'flowto', 'activedescendant']
    for (const name of names.map((n) => `aria-${n}`)) {
      for (const el of document.querySelectorAll(`[${name}]`)) {
        const ids = el.getAttribute(name) ?? ''
        el.removeAttribute(name)
        el.setAttribute(name, ids)
      }
    }
  })
}

/** Runs axe on the page as it is now; violations are soft failures with their nodes. */
async function expectNoViolations(page: Page, testInfo: TestInfo, where: string) {
  if (page.context().browser()?.browserType().name() === 'firefox') await resetIdReferences(page)
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const violations = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => `${n.target.join(' ')} – ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`),
  }))
  await testInfo.attach(`axe-${where}.json`, {
    body: JSON.stringify(violations, null, 2),
    contentType: 'application/json',
  })
  expect.soft(violations, `axe: ${where}`).toEqual([])
}

async function auditAt(
  page: Page,
  testInfo: TestInfo,
  name: string,
  path: string,
  ready: (page: Page) => Promise<void>,
) {
  for (const size of WIDTHS) {
    await page.setViewportSize(size)
    await page.goto(path)
    await ready(page)
    await expectNoViolations(page, testInfo, `${name}@${size.width}`)
  }
}

// Only for pages without data to load: elsewhere the title is there before the content,
// so those pages wait for their content instead (Issue #83).
const h1 = (name: string) => async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()
}

test.describe('Accessibility audit with axe (Issue #78)', () => {
  // Split up so each test stays well within the 60 s limit (axe at 3 widths per page).
  test('public pages: HOME and MARKETPLACE', async ({ page, registeredUser }, testInfo) => {
    await createListingAs(registeredUser, 'Lampa do audytu dostępności', { photos: 3 })

    await auditAt(page, testInfo, 'home', '/', async (p) => {
      await expect(loc.productCards(p).first()).toBeVisible()
    })
    await auditAt(page, testInfo, 'marketplace', '/marketplace', async (p) => {
      await expect(loc.productCards(p).first()).toBeVisible()
    })
    await auditAt(page, testInfo, 'marketplace-empty', '/marketplace?query=zzzzbrakwynikow', async (p) => {
      // The message, not only the page title: the listings may still be loading. An empty
      // database has a message of its own.
      await expect(p.getByRole('heading', { name: /^(Brak wyników|Jeszcze nic tu nie ma)$/ })).toBeVisible()
    })
  })

  test('public pages: PRODUCT', async ({ page, registeredUser }, testInfo) => {
    const listing = await createListingAs(registeredUser, 'Lampa do audytu dostępności', { photos: 3 })
    await auditAt(page, testInfo, 'product', `/product/${listing.id}`, h1('Lampa do audytu dostępności'))
  })

  test('public pages: errors, LOGIN and REGISTER', async ({ page }, testInfo) => {
    await auditAt(page, testInfo, 'product-missing', '/product/nie-ma-takiego', h1('Nie znaleziono ogłoszenia'))
    await auditAt(page, testInfo, 'not-found', '/nie-ma-takiej-strony', h1('Nie znaleziono strony'))
    await auditAt(page, testInfo, 'login', '/auth/login', h1('Zaloguj się'))
    await auditAt(page, testInfo, 'register', '/auth/register', h1('Załóż konto'))
  })

  test('form errors, drawers and dialogs', async ({ page, registeredUser }, testInfo) => {
    await createListingAs(registeredUser, 'Lampa do audytu dostępności')

    // Login with empty fields: errors next to the fields.
    await page.setViewportSize(WIDTHS[2])
    await page.goto('/auth/login')
    await page.getByRole('button', { name: 'Zaloguj się' }).click()
    await expect(page.getByLabel('E-mail')).toHaveAttribute('aria-invalid', 'true')
    await expectNoViolations(page, testInfo, 'login-errors@1440')

    await page.goto('/auth/register')
    await page.getByRole('button', { name: 'Załóż konto' }).click()
    await expect(page.getByLabel('Imię')).toHaveAttribute('aria-invalid', 'true')
    await expectNoViolations(page, testInfo, 'register-errors@1440')

    // Phone: filters drawer and menu open.
    await page.setViewportSize(WIDTHS[0])
    await page.goto('/marketplace')
    await expect(loc.productCards(page).first()).toBeVisible()
    await loc.filtersButton(page).click()
    await expect(loc.filtersDialog(page)).toBeVisible()
    await expectNoViolations(page, testInfo, 'filters-drawer@375')
    await page.keyboard.press('Escape')
    await loc.openMenu(page).click()
    await expect(loc.drawer(page)).toBeVisible()
    await expectNoViolations(page, testInfo, 'menu@375')
  })

  test('account pages: PROFILE and EDIT PROFILE', async ({ page, registeredUser }, testInfo) => {
    const listing = await createListingAs(registeredUser, 'Lampa do audytu dostępności', { photos: 2 })
    await logIn(page, registeredUser)

    await auditAt(page, testInfo, 'profile', '/profile', async (p) => {
      await expect(p.getByRole('region', { name: registeredUser.displayName })).toBeVisible()
      await expect(loc.myListings(p).getByRole('link', { name: listing.title, exact: true })).toBeVisible()
    })
    await auditAt(page, testInfo, 'profile-edit', '/profile/edit', async (p) => {
      await expect(p.getByLabel('Imię')).toHaveValue(registeredUser.displayName)
    })
  })

  test('listing forms, delete dialog and toast', async ({ page, registeredUser }, testInfo) => {
    const listing = await createListingAs(registeredUser, 'Lampa do audytu dostępności', { photos: 2 })
    await logIn(page, registeredUser)

    await auditAt(page, testInfo, 'listing-create', '/listing/create', h1('Dodaj ogłoszenie'))
    await auditAt(page, testInfo, 'listing-edit', `/listing/${listing.id}/edit`, async (p) => {
      await expect(loc.titleInput(p)).toHaveValue('Lampa do audytu dostępności')
    })

    // Create form with errors.
    await page.setViewportSize(WIDTHS[2])
    await page.goto('/listing/create')
    await loc.publish(page).click()
    await expect(loc.titleInput(page)).toHaveAttribute('aria-invalid', 'true')
    await expectNoViolations(page, testInfo, 'listing-create-errors@1440')

    // Toast after saving, then the delete dialog.
    await page.goto(`/listing/${listing.id}/edit`)
    await loc.saveChanges(page).click()
    await expect(page.locator('[aria-live="polite"]').getByText('Zmiany w ogłoszeniu zostały zapisane')).toBeVisible()
    await expectNoViolations(page, testInfo, 'toast@1440')

    await page.getByRole('button', { name: 'Usuń ogłoszenie' }).click()
    await expect(loc.deleteDialog(page)).toBeVisible()
    await expectNoViolations(page, testInfo, 'delete-dialog@1440')
    await page.keyboard.press('Escape')
  })

  // Issue #83: the count in the inactive tab was faded to 3.41:1. Both tabs are checked
  // in both states, once their counts are on screen.
  test('PROFILE listing tabs, active and inactive', async ({ page, registeredUser }, testInfo) => {
    await createListingAs(registeredUser, 'Lampa do audytu dostępności')
    await logIn(page, registeredUser)

    const tabsReady = (pressed: 'Aktywne (1)' | 'Sprzedane (0)') => async (p: Page) => {
      for (const name of ['Aktywne (1)', 'Sprzedane (0)'] as const) {
        await expect(loc.myListings(p).getByRole('button', { name })).toHaveAttribute(
          'aria-pressed',
          String(name === pressed),
        )
      }
    }
    await auditAt(page, testInfo, 'profile-active-tab', '/profile', tabsReady('Aktywne (1)'))
    await auditAt(page, testInfo, 'profile-sold-tab', '/profile?pokaz=sprzedane', tabsReady('Sprzedane (0)'))
  })

  test('FAVORITES with a card', async ({ page, registeredUser, otherUser }, testInfo) => {
    const listing = await createListingAs(registeredUser, 'Lampa do audytu dostępności')
    await logIn(page, otherUser)
    await auditAt(page, testInfo, 'favorites-empty', '/favorites', async (p) => {
      await expect(p.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeVisible()
    })
    await page.goto(`/product/${listing.id}`)
    await loc.addFavorite(page).click()
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([listing.id])
    await auditAt(page, testInfo, 'favorites', '/favorites', async (p) => {
      await expect(p.getByRole('heading', { name: 'Lampa do audytu dostępności' })).toBeVisible()
    })
  })
})

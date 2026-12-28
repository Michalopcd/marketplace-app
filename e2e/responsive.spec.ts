import type { Page, TestInfo } from '@playwright/test'
import { favoriteIdsOf } from './emulator'
import { logIn } from './fixtures/auth'
import { createListingAs, expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Responsive audit (Issue #77): every page at 375, 768 and 1440 px has no
 * horizontal scroll, no text sticking out of the screen or cut off by its box,
 * and buttons, fields and links are at least 44×44 px. A screenshot of each page
 * and width is attached to the report. Runs in the `desktop` project and sets
 * the viewport itself.
 */
const WIDTHS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
] as const

/** A long title with an unbroken word, to check that long names wrap. */
const LONG_TITLE =
  'Długa nazwa do sprawdzenia zawijania: Superwytrzymałyplecakturystycznyzestelażemaluminiowym 45 l'

/** A description with a long unbroken string (e.g. a pasted link). */
const LONG_DESCRIPTION =
  'Opis z długim ciągiem bez spacji: https://example.test/bardzo/dluga/sciezka/do/zdjec/plecaka/' +
  'a'.repeat(120)

const TOUCH_TARGET_PX = 44

/** RouteError's heading (#76): a page showing it is not "loaded". */
const ROUTE_ERROR_HEADING = 'Coś poszło nie tak'

interface LayoutReport {
  scrollWidth: number
  viewport: number
  /** Visible text whose box goes past the right edge of the screen. */
  outside: string[]
  /** Text wider than its own box: cut off by an `overflow: hidden` parent or spilling out. */
  clipped: string[]
  /** Buttons, fields and links whose tappable area is under 44×44 px. */
  small: string[]
}

async function layoutReport(page: Page): Promise<LayoutReport> {
  return page.evaluate((minSize) => {
    const describe = (el: Element) => {
      const label =
        el.getAttribute('aria-label') ?? (el as HTMLElement).innerText?.trim().slice(0, 40) ?? ''
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${label}"`
    }
    const isVisible = (el: Element) => {
      const r = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      // 1 px boxes are visually hidden text (`sr-only`, also its responsive variants).
      return (
        r.width > 1 &&
        r.height > 1 &&
        style.visibility !== 'hidden' &&
        !el.closest('.sr-only, [aria-hidden="true"], [inert]')
      )
    }
    const MEDIA = 'img, picture, video, canvas, svg'
    // Only containers that scroll on purpose (the category bar, a thumbnail strip)
    // may hold content past the edge. Hidden and clipped boxes are checked below.
    const inScroller = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX
        if (ox === 'auto' || ox === 'scroll') return true
      }
      return false
    }
    const hasOwnText = (el: Element) =>
      [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
    // Truncation on purpose: one line with an ellipsis or a line clamp.
    const truncatesOnPurpose = (el: Element) => {
      const s = getComputedStyle(el)
      return s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none'
    }

    const viewport = document.documentElement.clientWidth
    const all = [...document.body.querySelectorAll('*')].filter(isVisible)

    // Media cropped by a gallery or card (object-cover, slides) is expected.
    const outside = all
      .filter((el) => !el.matches(MEDIA) && !el.closest(MEDIA) && !inScroller(el))
      .filter((el) => el.getBoundingClientRect().right > viewport + 1)
      .map(describe)

    const clipped = all
      .filter((el) => hasOwnText(el) && !el.matches('input, textarea, select') && !inScroller(el))
      .filter((el) => !truncatesOnPurpose(el))
      // An inline element has no box of its own: its clientWidth is always 0, and Firefox
      // reports its text width as scrollWidth (Issue #83). Its block parent clips it, so
      // the text is measured there.
      .map((el) => {
        let box = el
        while (box.parentElement && getComputedStyle(box).display === 'inline') box = box.parentElement
        return box
      })
      .filter((el, i, boxes) => boxes.indexOf(el) === i && !truncatesOnPurpose(el))
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${describe(el)} ${el.scrollWidth}>${el.clientWidth}`)

    /** The box that reacts to a tap. */
    const targetOf = (el: Element): Element => {
      // Checkboxes and radios: the label around them.
      const label = el.closest('label')
      if (label) return label
      // Price fields: the bordered field around the input.
      const parent = el.parentElement
      if (parent && el.tagName === 'INPUT' && parseFloat(getComputedStyle(parent).borderTopWidth) > 0) {
        return parent
      }
      // A link stretched over a card with `::after { position: absolute; inset: 0 }`:
      // the card (the nearest positioned ancestor) is the target.
      if (el.tagName === 'A' && getComputedStyle(el, '::after').position === 'absolute') {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          if (getComputedStyle(p).position !== 'static') return p
        }
      }
      return el
    }
    // WCAG 2.5.8 exempts links inside a sentence: their size is set by the text.
    const isInlineInText = (el: Element) => {
      const parent = el.parentElement
      return (
        el.tagName === 'A' &&
        !!parent &&
        [...parent.childNodes].some((n) => n !== el && n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
      )
    }
    const small = all
      .filter((el) => el.matches('button, input:not([type=hidden]), select, textarea, [role=button], a[href]'))
      .filter((el) => el.getAttribute('tabindex') !== '-1' && !isInlineInText(el))
      // A native file input behind a styled drop zone is not a target itself.
      .filter((el) => !(el instanceof HTMLInputElement && el.type === 'file'))
      .map((el) => [el, targetOf(el).getBoundingClientRect()] as const)
      .filter(([, r]) => r.width < minSize - 0.5 || r.height < minSize - 0.5)
      .map(([el, r]) => `${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`)

    return { scrollWidth: document.documentElement.scrollWidth, viewport, outside, clipped, small }
  }, TOUCH_TARGET_PX)
}

function expectLayout(report: LayoutReport, where: string) {
  expect.soft(report.scrollWidth, `${where}: horizontal scroll`).toBeLessThanOrEqual(report.viewport)
  expect.soft(report.outside, `${where}: outside the screen`).toEqual([])
  expect.soft(report.clipped, `${where}: text cut off or spilling out`).toEqual([])
  expect.soft(report.small, `${where}: targets under 44 px`).toEqual([])
}

/** Checks one page at every width; `ready` waits for the content of that page. */
async function auditPage(
  page: Page,
  testInfo: TestInfo,
  name: string,
  path: string,
  ready: (page: Page) => Promise<void>,
  widths: readonly { width: number; height: number }[] = WIDTHS,
) {
  for (const size of widths) {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto(path)
    await ready(page)
    // An error view is never the page under test (RouteError, #76).
    await expect(page.getByRole('heading', { name: ROUTE_ERROR_HEADING })).toHaveCount(0)
    const report = await layoutReport(page)
    await testInfo.attach(`${name}-${size.width}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })
    await testInfo.attach(`${name}-${size.width}.json`, {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json',
    })
    expectLayout(report, `${name} @${size.width}`)
  }
}

const h1 = (name: string) => async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()
}

async function waitForAnimations(dialog: ReturnType<Page['getByRole']>) {
  await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
}

test.describe('Responsive audit (Issue #77)', () => {
  test('public pages', async ({ page }, testInfo) => {
    await auditPage(page, testInfo, 'home', '/', h1('Daj rzeczom drugie życie'))
    await auditPage(page, testInfo, 'marketplace-empty', '/marketplace?query=zzzzbrakwynikow', async (p) => {
      await expect(p.getByRole('heading', { level: 1, name: 'Wszystkie produkty' })).toBeVisible()
      // "Brak wyników" when other listings exist, "Jeszcze nic tu nie ma" on an empty database.
      await expect(
        p.getByRole('heading', { level: 3, name: 'Brak wyników' })
          .or(p.getByRole('heading', { level: 2, name: 'Jeszcze nic tu nie ma' })),
      ).toBeVisible()
    })
    await auditPage(page, testInfo, 'login', '/auth/login', async (p) => {
      await h1('Zaloguj się')(p)
      await expect(p.getByLabel('E-mail')).toBeVisible()
    })
    await auditPage(page, testInfo, 'register', '/auth/register', async (p) => {
      await h1('Załóż konto')(p)
      await expect(p.getByLabel('Powtórz hasło')).toBeVisible()
    })
    await auditPage(page, testInfo, 'not-found', '/nie-ma-takiej-strony', h1('Nie znaleziono strony'))
    await auditPage(page, testInfo, 'product-missing', '/product/nie-ma-takiego', h1('Nie znaleziono ogłoszenia'))
  })

  test('MARKETPLACE with the fashion subcategories open', async ({ page, registeredUser }, testInfo) => {
    await createListingAs(registeredUser, LONG_TITLE)
    await auditPage(page, testInfo, 'marketplace-fashion', '/marketplace?category=fashion', h1('Moda'))
  })

  for (const size of WIDTHS.filter((s) => s.width < 1024)) {
    test(`menu and filters drawers at ${size.width} px, with the keyboard`, async ({
      page,
      registeredUser,
    }, testInfo) => {
      await createListingAs(registeredUser, LONG_TITLE)
      await page.setViewportSize({ width: size.width, height: size.height })
      await page.goto('/marketplace')
      await expect(loc.productCards(page).filter({ hasText: LONG_TITLE })).toBeVisible()

      // Filters drawer: opens, fits the screen, closes with Escape and gives focus back.
      await loc.filtersButton(page).focus()
      await page.keyboard.press('Enter')
      await expect(loc.filtersDialog(page)).toBeVisible()
      await waitForAnimations(loc.filtersDialog(page))
      await loc.filtersDialog(page).getByText('Moda', { exact: true }).click()
      await testInfo.attach(`filters-drawer-${size.width}`, { body: await page.screenshot(), contentType: 'image/png' })
      expectLayout(await layoutReport(page), `filters drawer @${size.width}`)
      await page.keyboard.press('Escape')
      await expect(loc.filtersDialog(page)).toBeHidden()
      await expect(loc.filtersButton(page)).toBeFocused()

      // Navigation menu: only below 768 px (from `md` the header shows the full navigation).
      if (size.width >= 768) {
        await expect(loc.openMenu(page)).toBeHidden()
        return
      }
      await loc.openMenu(page).focus()
      await page.keyboard.press('Enter')
      await expect(loc.drawer(page)).toBeVisible()
      // Measure once the slide-in has finished, not halfway.
      await waitForAnimations(loc.drawer(page))
      await testInfo.attach(`menu-${size.width}`, { body: await page.screenshot(), contentType: 'image/png' })
      expectLayout(await layoutReport(page), `menu @${size.width}`)
      await page.keyboard.press('Escape')
      await expect(loc.drawer(page)).toBeHidden()
      await expect(loc.openMenu(page)).toBeFocused()
    })
  }

  test('listing pages with a long title and FAVORITES', async ({
    page,
    registeredUser,
    otherUser,
  }, testInfo) => {
    const listing = await createListingAs(registeredUser, LONG_TITLE, { photos: 3 })

    await auditPage(page, testInfo, 'marketplace', '/marketplace', async (p) => {
      await expect(loc.productCards(p).filter({ hasText: LONG_TITLE })).toBeVisible()
    })
    await auditPage(page, testInfo, 'home-with-listing', '/', async (p) => {
      await h1('Daj rzeczom drugie życie')(p)
      await expect(loc.productCards(p).filter({ hasText: LONG_TITLE }).first()).toBeVisible()
    })

    // FAVORITES with a card: another user saves the listing.
    await logIn(page, otherUser)
    await auditPage(page, testInfo, 'favorites-empty', '/favorites', async (p) => {
      await h1('Ulubione')(p)
      await expect(p.getByRole('heading', { level: 2, name: 'Nie masz jeszcze ulubionych' })).toBeVisible()
    })
    await page.goto(`/product/${listing.id}`)
    await loc.addFavorite(page).click()
    await expect(loc.removeFavorite(page)).toHaveAttribute('aria-pressed', 'true')
    // Saved in Firestore before auditPage reloads the page (as in favorites.spec).
    await expect.poll(() => favoriteIdsOf(otherUser.localId)).toEqual([listing.id])
    await auditPage(page, testInfo, 'favorites', '/favorites', async (p) => {
      await h1('Ulubione')(p)
      await expect(p.getByRole('heading', { name: LONG_TITLE })).toBeVisible()
    })
  })

  test('account and listing form pages of the owner', async ({ page, registeredUser }, testInfo) => {
    const listing = await createListingAs(registeredUser, LONG_TITLE, { photos: 3 })
    await logIn(page, registeredUser)

    await auditPage(page, testInfo, 'profile', '/profile', async (p) => {
      await h1('Mój profil')(p)
      await expect(p.getByRole('heading', { name: LONG_TITLE })).toBeVisible()
    })
    await auditPage(page, testInfo, 'profile-edit', '/profile/edit', async (p) => {
      await h1('Edytuj profil')(p)
      await expect(p.getByRole('button', { name: 'Zapisz zmiany' })).toBeVisible()
    })
    await auditPage(page, testInfo, 'listing-create', '/listing/create', async (p) => {
      await h1('Dodaj ogłoszenie')(p)
      await expect(loc.titleInput(p)).toBeVisible()
    })
    await auditPage(page, testInfo, 'listing-edit', `/listing/${listing.id}/edit`, async (p) => {
      await expect(loc.titleInput(p)).toHaveValue(LONG_TITLE)
    })
  })

  test('PRODUCT DETAILS with a long title and a long description', async ({ page, registeredUser }, testInfo) => {
    const listing = await createListingAs(registeredUser, LONG_TITLE, {
      photos: 3,
      description: LONG_DESCRIPTION,
    })
    await auditPage(page, testInfo, 'product', `/product/${listing.id}`, async (p) => {
      await h1(LONG_TITLE)(p)
      await expect(p.getByText(LONG_DESCRIPTION)).toBeVisible()
    })
  })

  test('EDIT LISTING with five photos keeps 44 px photo buttons inside the tiles', async ({
    page,
    registeredUser,
  }, testInfo) => {
    const listing = await createListingAs(registeredUser, 'Pięć zdjęć do sprawdzenia', { photos: 5 })
    await logIn(page, registeredUser)
    // 1024 px too: there the form shares the row with the side cards and is narrowest.
    const widths = [...WIDTHS, { width: 1024, height: 768 }]
    await auditPage(page, testInfo, 'listing-edit-5-photos', `/listing/${listing.id}/edit`, async (p) => {
      await expect(loc.titleInput(p)).toHaveValue('Pięć zdjęć do sprawdzenia')
      await expect(p.getByRole('button', { name: 'Usuń: zdjęcie 5' })).toBeVisible()
    }, widths)

    for (const size of widths) {
      await page.setViewportSize({ width: size.width, height: size.height })
      const tiles = page.getByRole('list').filter({ has: page.getByRole('button', { name: /^Usuń: zdjęcie/ }) }).getByRole('listitem')
      await expect(tiles).toHaveCount(5)
      const problems = await tiles.evaluateAll((items) =>
        items.flatMap((tile, i) => {
          const box = tile.getBoundingClientRect()
          return [...tile.querySelectorAll('button')].flatMap((b) => {
            const r = b.getBoundingClientRect()
            const out: string[] = []
            if (r.width < 43.5 || r.height < 43.5) out.push(`tile ${i + 1}: ${b.getAttribute('aria-label')} ${r.width}×${r.height}`)
            if (r.left < box.left - 0.5 || r.right > box.right + 0.5) out.push(`tile ${i + 1}: ${b.getAttribute('aria-label')} outside the tile`)
            return out
          })
        }),
      )
      expect.soft(problems, `photo buttons @${size.width}`).toEqual([])
    }
  })
})

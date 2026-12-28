import type { Page } from '@playwright/test'
import { logIn } from './fixtures/auth'
import { createListingAs, expect, makeJpeg, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Keyboard and focus (Issue #78): what axe cannot check. Main flows with the
 * keyboard alone, a visible focus ring on every stop, no keyboard trap, focus
 * kept inside dialogs and given back on Escape, reflow at 320 px (400 % zoom)
 * and reduced motion.
 */

interface FocusStop {
  name: string
  ring: boolean
  inViewport: boolean
  /** The same element as at the previous stop: Tab did not move focus (a trap). */
  same: boolean
  /** The last element of the page that takes focus. */
  last: boolean
}

/**
 * The look of an element as far as a focus ring goes: its outline and shadow,
 * its `::before`/`::after` (a link stretched over a card), two parents
 * (`focus-within` on a bordered field) and its first children (a card photo
 * with `group-focus-visible`). Runs in the page.
 */
const LOOK_SCRIPT = `
  window.__ringLook = (el) => [
    getComputedStyle(el),
    getComputedStyle(el, '::before'),
    getComputedStyle(el, '::after'),
    ...(el.parentElement ? [getComputedStyle(el.parentElement)] : []),
    ...(el.parentElement && el.parentElement.parentElement ? [getComputedStyle(el.parentElement.parentElement)] : []),
    ...[...el.querySelectorAll('*')].slice(0, 12).map((c) => getComputedStyle(c)),
  ].map((s) => s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor + '|' + s.boxShadow + '|' + s.borderColor).join('//')
`

/**
 * Remembers how every focusable element looks without focus, before the Tab
 * walk starts. Measuring later never moves focus (no blur/focus), so menus and
 * focus-out handlers are not triggered.
 */
async function rememberUnfocusedLook(page: Page) {
  await page.evaluate(`${LOOK_SCRIPT};
    window.__unfocused = new Map();
    for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')) {
      if (el !== document.activeElement) window.__unfocused.set(el, window.__ringLook(el));
    }`)
}

/**
 * What has focus now: its name, whether it matches `:focus-visible` and looks
 * different from its remembered unfocused look, and whether it is on screen.
 * An element added after the snapshot counts only with a ring of its own.
 */
async function focusStop(page: Page): Promise<FocusStop | null> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __ringLook: (el: Element) => string
      __unfocused: Map<Element, string>
      __lastStop?: Element
    }
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) return null
    const before = w.__unfocused.get(el)
    // Without a snapshot (rendered later, e.g. cards loaded after the heading):
    // an outline on the element or its pseudo-elements.
    const ownRing = [getComputedStyle(el), getComputedStyle(el, '::before'), getComputedStyle(el, '::after')].some(
      (st) => st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0,
    )
    const same = w.__lastStop === el
    w.__lastStop = el
    const r = el.getBoundingClientRect()
    const name = el.getAttribute('aria-label') ?? el.innerText?.trim().slice(0, 40) ?? ''
    const focusable = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')].filter(
      (other) => other.getClientRects().length > 0 && !other.matches(':disabled'),
    )
    return {
      same,
      last: focusable.at(-1) === el,
      name: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${name}"`,
      ring: el.matches(':focus-visible') && (before === undefined ? ownRing : w.__ringLook(el) !== before),
      inViewport: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
    }
  })
}

/** Tabs `count` times; every stop must show a ring, be on screen and differ from the last. */
async function tabThrough(page: Page, count: number) {
  const problems: string[] = []
  for (let i = 0; i < count; i++) {
    await page.keyboard.press('Tab')
    let stop = await focusStop(page)
    if (stop?.same && stop.last) {
      // The end of the page: Firefox moves focus on to its own toolbar, while the page still
      // names its last element (Issue #83). One more Tab must leave it, or it is a trap.
      await page.keyboard.press('Tab')
      stop = await focusStop(page)
    }
    if (!stop) break
    if (!stop.ring) problems.push(`no focus ring: ${stop.name}`)
    if (!stop.inViewport) problems.push(`off screen: ${stop.name}`)
    if (stop.same) problems.push(`stuck on: ${stop.name}`)
  }
  return problems
}

const WIDTHS = [
  { width: 375, height: 812 },
  { width: 1440, height: 900 },
] as const

test.describe('Keyboard and focus (Issue #78)', () => {
  for (const size of WIDTHS) {
    test(`skip link and a visible focus ring on every stop at ${size.width} px`, async ({
      page,
      registeredUser,
    }) => {
      await createListingAs(registeredUser, 'Lampa do sprawdzenia klawiatury')
      // No transitions, so the focused look is measured at once.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize(size)

      for (const path of ['/', '/marketplace', '/auth/login']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        // First Tab: the skip link, visible and moving focus to <main>.
        await page.keyboard.press('Tab')
        const skip = page.getByRole('link', { name: 'Przejdź do treści' })
        await expect(skip).toBeFocused()
        await expect(skip).toBeInViewport()
        await page.keyboard.press('Enter')
        await expect(page.locator('main')).toBeFocused()
        await rememberUnfocusedLook(page)

        expect.soft(await tabThrough(page, 30), `${path} @${size.width}`).toEqual([])
      }
    })
  }

  test('LOGIN with the keyboard alone: errors linked to the fields, then logged in', async ({
    page,
    registeredUser,
  }) => {
    await page.goto('/auth/login')
    await loc.emailInput(page).focus()
    // Empty form: errors next to the fields, read out with them.
    await page.keyboard.press('Enter')
    const email = loc.emailInput(page)
    await expect(email).toHaveAttribute('aria-invalid', 'true')
    const errorId = (await email.getAttribute('aria-describedby'))?.split(' ').at(-1) ?? ''
    await expect(page.locator(`[id="${errorId}"]`)).toBeVisible()
    await expect(email).toHaveAccessibleDescription(/.+/)

    await email.focus()
    await page.keyboard.type(registeredUser.email)
    await page.keyboard.press('Tab')
    await expect(loc.passwordInput(page)).toBeFocused()
    await page.keyboard.type(registeredUser.password)
    await page.keyboard.press('Enter')
    await expect(page).not.toHaveURL(/\/auth\/login/)
    await expect(page.getByRole('button', { name: /Menu konta/ })).toBeVisible()
  })

  test('MARKETPLACE filters and sorting with the keyboard at 1440 px', async ({ page, registeredUser }) => {
    await createListingAs(registeredUser, 'Lampa do sprawdzenia klawiatury')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/marketplace')
    await expect(loc.productCards(page).first()).toBeVisible()

    const home = loc.filtersSidebar(page).getByRole('radio', { name: 'Dom' })
    await home.focus()
    await page.keyboard.press('Space')
    await expect(page).toHaveURL(/category=home/)
    await expect(loc.filtersSidebar(page).getByRole('radio', { name: 'Dom' })).toBeChecked()

    const sort = loc.sortSelect(page)
    await sort.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/sortBy=/)
  })

  test('GALLERY with the keyboard', async ({ page, registeredUser }) => {
    const listing = await createListingAs(registeredUser, 'Lampa do sprawdzenia klawiatury', { photos: 3 })
    await page.goto(`/product/${listing.id}`)
    const gallery = page.getByRole('region', { name: 'Galeria zdjęć' })
    await page.getByRole('button', { name: 'Następne zdjęcie' }).focus()
    await page.keyboard.press('Enter')
    await expect(gallery.getByRole('status')).toHaveText('Zdjęcie 2 z 3')
    await page.getByRole('button', { name: 'Pokaż zdjęcie 2 z 3' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('button', { name: 'Pokaż zdjęcie 3 z 3' })).toHaveAttribute('aria-current', 'true')
  })

  test('DELETE dialog keeps focus inside, closes on Escape and gives focus back', async ({
    page,
    registeredUser,
  }) => {
    const listing = await createListingAs(registeredUser, 'Lampa do sprawdzenia klawiatury')
    await logIn(page, registeredUser)
    await page.goto(`/listing/${listing.id}/edit`)
    const open = page.getByRole('button', { name: 'Usuń ogłoszenie' })
    await open.focus()
    await page.keyboard.press('Enter')
    const dialog = loc.deleteDialog(page)
    await expect(dialog).toBeVisible()

    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(i % 2 ? 'Shift+Tab' : 'Tab')
      const inside = await dialog.evaluate((d) => d.contains(document.activeElement))
      expect(inside, `focus left the dialog after key ${i + 1}`).toBe(true)
    }

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(open).toBeFocused()
  })

  test('reflow at 320 px (400 % zoom of 1280 px): no horizontal scroll', async ({ page, registeredUser }) => {
    const listing = await createListingAs(registeredUser, 'Lampa do sprawdzenia klawiatury', { photos: 2 })
    await page.setViewportSize({ width: 320, height: 256 })
    for (const path of ['/', '/marketplace', `/product/${listing.id}`, '/auth/login', '/auth/register']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect.soft(overflow, `${path} scrolls sideways at 320 px`).toBeLessThanOrEqual(0)
    }
  })

  test('reduced motion: the drawers open without animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')
    await loc.openMenu(page).click()
    await expect(loc.drawer(page)).toBeVisible()
    const durations = await loc.drawer(page).evaluate((el) =>
      el.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().duration ?? 0)),
    )
    for (const d of durations) expect(d).toBeLessThanOrEqual(1)
  })
})

test.describe('Names and the photo picker without a mouse (Issue #78)', () => {
  test('ACCOUNT control is named with the visible user name at 375, 768 and 1440 px', async ({
    page,
    registeredUser,
  }) => {
    await logIn(page, registeredUser)
    const name = registeredUser.displayName
    for (const size of [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(size)
      await page.goto('/')
      if (size.width < 768) {
        // Phone: a photo link to the profile; the menu button is hidden.
        await expect(page.getByRole('link', { name: `Mój profil: ${name}` })).toBeVisible()
        await expect(page.getByRole('button', { name: /^Menu konta/ })).toBeHidden()
        continue
      }
      const button = page.getByRole('button', { name: /^Menu konta/ })
      await expect(button).toBeVisible()
      await expect(button).toHaveAccessibleName(`Menu konta: ${name}`)
      // From 1024 px the name is on screen; it is in the accessible name once.
      if (size.width >= 1024) await expect(button).toContainText(name)
    }
  })

  test('PHOTOS are added with the keyboard alone (Enter on the drop zone)', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/listing/create')
    await expect(page.getByRole('heading', { level: 1, name: 'Dodaj ogłoszenie' })).toBeVisible()
    const zone = page.getByRole('button', { name: /Przeciągnij zdjęcia tutaj/ })
    await expect(zone).toHaveAccessibleDescription(/Dodaj od 1 do 10 zdjęć/)
    // Listen first, then focus: Playwright turns the interception on without waiting for it,
    // so on a slow machine a listener added right before Enter could miss the picker (Issue #81).
    const chooser = page.waitForEvent('filechooser')
    await zone.focus()
    await expect(zone).toBeFocused()
    await page.keyboard.press('Enter')
    await (await chooser).setFiles({ name: 'lampa.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(page, 800, 600) })
    await expect(page.getByRole('button', { name: 'Usuń: zdjęcie 1' })).toBeVisible()
  })
})

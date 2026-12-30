import { MARKETPLACE_CODE, PROFILE_CODE } from './appCode'
import { logIn } from './fixtures/auth'
import { expect, test } from './fixtures/listings'
import { loc } from './helpers'

/**
 * Pages loaded on demand (Issue #79): entered straight from the address bar,
 * after a reload, and when the page's code cannot be downloaded.
 */
test.describe('Pages loaded on demand', () => {
  test('MARKETPLACE opens from its address and after a reload', async ({ page }) => {
    await page.goto('/marketplace')
    const heading = page.getByRole('heading', { level: 1, name: 'Wszystkie produkty' })
    await expect(heading).toBeVisible()
    await page.reload()
    await expect(heading).toBeVisible()
  })

  test('PRODUCT DETAILS opens from its address and after a reload', async ({ page, ownListing }) => {
    await page.goto(`/product/${ownListing.id}`)
    const heading = page.getByRole('heading', { level: 1, name: ownListing.title })
    await expect(heading).toBeVisible()
    await page.reload()
    await expect(heading).toBeVisible()
  })

  test('PROFILE opens from its address and after a reload, signed in', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile')
    await expect(loc.profileCard(page, registeredUser.displayName)).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(loc.profileCard(page, registeredUser.displayName)).toBeVisible()
  })

  // Registration ends on /profile: its code is fetched while the form is filled in,
  // so the redirect does not wait for the network.
  for (const path of ['/auth/register', '/auth/login']) {
    test(`${path} fetches the PROFILE code in advance`, async ({ page }) => {
      const profileCode = page.waitForRequest(PROFILE_CODE, { timeout: 5000 })
      await page.goto(path)
      await profileCode
    })
  }

  test('HOME does not fetch the PROFILE code', async ({ page }) => {
    const urls: string[] = []
    page.on('request', (request) => urls.push(request.url()))
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(urls.filter((url) => PROFILE_CODE.test(url))).toEqual([])
  })

  for (const entry of ['link', 'address'] as const) {
    test(`a page whose code fails to download shows the error view and recovers (${entry})`, async ({ page }) => {
      await page.route(MARKETPLACE_CODE, (route) => route.abort())

      if (entry === 'address') {
        await page.goto('/marketplace')
      } else {
        await page.goto('/')
        await page.getByRole('navigation', { name: 'Kategorie' }).getByRole('link', { name: 'Elektronika' }).click()
      }

      const retry = page.getByRole('main').getByRole('button', { name: 'Spróbuj ponownie' })
      await expect(retry).toBeVisible()
      // The layout stays, so the user can also go elsewhere.
      await expect(page.getByRole('banner')).toBeVisible()

      await page.unroute(MARKETPLACE_CODE)
      await retry.click()
      await expect(
        page.getByRole('heading', { level: 1, name: entry === 'address' ? 'Wszystkie produkty' : 'Elektronika' }),
      ).toBeVisible()
    })
  }
})

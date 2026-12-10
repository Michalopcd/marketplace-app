import { expect, logIn, submitLogin, test } from './fixtures/auth'
import { loc } from './helpers'

/**
 * ProtectedRoute and the session on the Firebase Auth Emulator (Issue #26).
 */
test.describe('Protected /profile', () => {
  test('sends a guest to login and back to /profile after signing in', async ({ page, registeredUser }) => {
    await page.goto('/profile?tab=dane')

    await expect(page).toHaveURL(/\/auth\/login$/)
    await expect(loc.profileHeading(page)).toHaveCount(0)

    await submitLogin(page, registeredUser)

    await expect(page).toHaveURL(/\/profile\?tab=dane$/)
    await expect(loc.profileData(page)).toContainText(registeredUser.email)
  })

  test('keeps the session after a reload', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile')
    await expect(loc.profileData(page)).toContainText(registeredUser.displayName)

    await page.reload()

    await expect(page).toHaveURL(/\/profile$/)
    await expect(loc.profileData(page)).toContainText(registeredUser.displayName)
    await expect(loc.accountButton(page)).toBeVisible()
  })

  test('sends a signed-in user away from the login page', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)

    await page.goto('/auth/login')

    await expect(page).toHaveURL(/\/$/)
    await expect(loc.homeHeading(page)).toBeVisible()
  })

  test('logging out on /profile lands on home, and /profile is guarded again', async ({ page, registeredUser }) => {
    await logIn(page, registeredUser)
    await page.goto('/profile')

    await loc.accountButton(page).click()
    await loc.logoutButton(page).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(loc.headerLoginLink(page)).toBeVisible()

    // The session is gone for good, also after a reload.
    await page.goto('/profile')
    await expect(page).toHaveURL(/\/auth\/login$/)
  })
})

import { findAccountId, getDocument } from './emulator'
import { expect, submitLogin, test } from './fixtures/auth'
import { loc } from './helpers'

/**
 * Auth flows on the Firebase Auth Emulator (Issue #26): registration, login,
 * Firebase errors and field validation. Each test has its own account.
 */
test.describe('Registration', () => {
  test('registers, shows the name on /profile without a reload, keeps it after one, then logs out', async ({
    page,
    uniqueUser,
  }) => {
    await page.goto('/auth/register')
    await loc.nameInput(page).fill(uniqueUser.displayName)
    await loc.emailInput(page).fill(uniqueUser.email)
    await loc.passwordInput(page).fill(uniqueUser.password)
    await loc.confirmPasswordInput(page).fill(uniqueUser.password)
    await loc.registerSubmit(page).click()

    // Straight to /profile, with the name already there.
    await expect(page).toHaveURL(/\/profile$/)
    await expect(loc.profileHeading(page)).toBeVisible()
    await expect(loc.profileCard(page, uniqueUser.displayName)).toBeVisible()
    await expect(loc.profileData(page)).toContainText(uniqueUser.email)
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${uniqueUser.displayName}`)

    await page.reload()
    await expect(loc.profileCard(page, uniqueUser.displayName)).toBeVisible()

    // The public profile (Issue #41, US-4.9 scenario 8): exactly the public
    // fields, and the e-mail nowhere in it.
    const uid = (await findAccountId(uniqueUser.email)) ?? ''
    await expect.poll(() => getDocument('users', uid)).not.toBeNull()
    const profile = await getDocument('users', uid)
    expect(Object.keys(profile ?? {}).sort()).toEqual(['avatarUrl', 'bio', 'createdAt', 'name', 'updatedAt'])
    expect(profile).toMatchObject({ name: uniqueUser.displayName, avatarUrl: null, bio: '' })
    expect(JSON.stringify(profile)).not.toContain(uniqueUser.email)

    await loc.accountButton(page).click()
    await loc.logoutButton(page).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(loc.homeHeading(page)).toBeVisible()
    await expect(loc.headerLoginLink(page)).toBeVisible()
  })

  test('shows an error when the e-mail is already taken', async ({ page, registeredUser }) => {
    await page.goto('/auth/register')
    await loc.nameInput(page).fill('Ktoś Inny')
    await loc.emailInput(page).fill(registeredUser.email)
    await loc.passwordInput(page).fill(registeredUser.password)
    await loc.confirmPasswordInput(page).fill(registeredUser.password)
    await loc.registerSubmit(page).click()

    await expect(loc.formAlert(page)).toHaveText(
      'Konto z tym adresem e-mail już istnieje. Zaloguj się albo użyj innego adresu.',
    )
    await expect(page).toHaveURL(/\/auth\/register$/)
    // Focus goes back to the first field, ready for a correction.
    await expect(loc.nameInput(page)).toBeFocused()
  })

  // Issue #84: the emulator has no password policy, so its answer is the one of real Firebase.
  test('names the password rules when Firebase refuses the password', async ({ page, uniqueUser }) => {
    await page.route('**/accounts:signUp?*', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback()
      await route.fulfill({
        status: 400,
        headers: { 'access-control-allow-origin': '*' },
        json: {
          error: {
            code: 400,
            message: 'PASSWORD_DOES_NOT_MEET_REQUIREMENTS : Missing password requirements: [Password must contain a non-alphanumeric character]',
          },
        },
      })
    })
    await page.goto('/auth/register')
    await loc.nameInput(page).fill(uniqueUser.displayName)
    await loc.emailInput(page).fill(uniqueUser.email)
    await loc.passwordInput(page).fill(uniqueUser.password)
    await loc.confirmPasswordInput(page).fill(uniqueUser.password)
    await loc.registerSubmit(page).click()

    await expect(loc.formAlert(page)).toHaveText(
      'Hasło nie spełnia zasad. Użyj co najmniej 8 znaków, wielkiej litery A–Z i znaku specjalnego, np. ! @ # lub ?.',
    )
    await expect(page).toHaveURL(/\/auth\/register$/)
  })

  test('a password whose only extra character is "+" is explained next to the field', async ({ page }) => {
    await page.goto('/auth/register')
    await loc.passwordInput(page).fill('Secret123+')
    await loc.registerSubmit(page).click()

    await expect(loc.passwordInput(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(loc.passwordInput(page)).toHaveAccessibleDescription(/Znaki \+ = € nie wystarczą\./)
    await expect(loc.formAlert(page)).toHaveCount(0)
  })

  test('validates the fields before sending anything', async ({ page }) => {
    await page.goto('/auth/register')
    await loc.emailInput(page).fill('nie-email')
    await loc.passwordInput(page).fill('krotkie')
    await loc.confirmPasswordInput(page).fill('inne')
    await loc.registerSubmit(page).click()

    await expect(loc.nameInput(page)).toHaveAccessibleDescription(/Podaj imię\./)
    await expect(loc.emailInput(page)).toHaveAccessibleDescription(/Podaj poprawny adres e-mail/)
    await expect(loc.passwordInput(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(loc.confirmPasswordInput(page)).toHaveAccessibleDescription(/Hasła nie są takie same\./)
    await expect(loc.formAlert(page)).toHaveCount(0)
    await expect(page).toHaveURL(/\/auth\/register$/)
  })
})

test.describe('Login', () => {
  test('logs in with valid credentials and shows the account in the header', async ({ page, registeredUser }) => {
    await page.goto('/auth/login')
    await submitLogin(page, registeredUser)

    await expect(page).toHaveURL(/\/$/)
    await expect(loc.accountButton(page)).toHaveAccessibleName(`Menu konta: ${registeredUser.displayName}`)
    await expect(loc.headerLoginLink(page)).toHaveCount(0)
  })

  test('rejects a wrong password with one message and keeps the user signed out', async ({
    page,
    registeredUser,
  }) => {
    await page.goto('/auth/login')
    await submitLogin(page, { email: registeredUser.email, password: 'Zle!Haslo1' })

    await expect(loc.formAlert(page)).toHaveText('Nieprawidłowy e-mail lub hasło. Sprawdź dane i spróbuj ponownie.')
    await expect(loc.emailInput(page)).toBeFocused()
    await expect(page).toHaveURL(/\/auth\/login$/)
    await expect(loc.headerLoginLink(page)).toBeVisible()
  })

  test('gives the same message for an e-mail with no account', async ({ page, uniqueUser }) => {
    await page.goto('/auth/login')
    await submitLogin(page, uniqueUser)

    await expect(loc.formAlert(page)).toHaveText('Nieprawidłowy e-mail lub hasło. Sprawdź dane i spróbuj ponownie.')
  })

  test('validates empty and malformed fields', async ({ page }) => {
    await page.goto('/auth/login')
    await loc.loginSubmit(page).click()

    await expect(loc.emailInput(page)).toHaveAccessibleDescription(/Podaj adres e-mail\./)
    await expect(loc.passwordInput(page)).toHaveAccessibleDescription(/Podaj hasło\./)

    await loc.emailInput(page).fill('anna@')
    await expect(loc.emailInput(page)).toHaveAccessibleDescription(/Podaj poprawny adres e-mail/)
    await expect(loc.formAlert(page)).toHaveCount(0)
  })
})

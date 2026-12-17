import { createHash, randomUUID } from 'node:crypto'
import type { BrowserContext, Page } from '@playwright/test'
import { createAccount, deleteUserData, findAccountId, type EmulatorAccount } from '../emulator'
import { loc } from '../helpers'
import { test as base, expect } from './base'

/**
 * Playwright fixtures for auth E2E tests (Issue #26).
 *
 * Isolation: every test gets its own e-mail, built from the worker, a hash of the
 * test id, repeat and retry numbers plus a random suffix, so no two tests ever share an
 * account, whatever the order, parallelism or repetition. After the test the
 * fixture deletes only its own account and what it owns (Issue #41): profile
 * `/users/{uid}`, listings with its `userId` and files under `users/{uid}/`.
 * Each test already has its own browser context (own localStorage and
 * IndexedDB), so a Firebase session never leaks.
 */
export interface TestUser {
  email: string
  password: string
  displayName: string
}

interface AuthFixtures {
  /** Fresh credentials with no account yet: for registering through the UI. */
  uniqueUser: TestUser
  /** An account created through the emulator REST API, before the test starts. */
  registeredUser: EmulatorAccount
  /** Console errors (with the resource URL, if any) and uncaught page errors seen during the test. */
  consoleErrors: string[]
}

// Meets the REGISTER rules: 8+ characters, an uppercase letter and a special character.
const PASSWORD = 'Sekret!2026'

export const test = base.extend<AuthFixtures>({
  uniqueUser: async ({ context }, use, testInfo) => {
    // Only [a-z0-9-] and about 45 characters: the test id is hashed to 8 hex
    // characters instead of being used whole, e.g. e2e-w1-1a2b3c4d-e0-r0-9f8e7d6c@example.test.
    const id = [
      `w${testInfo.workerIndex}`,
      createHash('sha256').update(testInfo.testId).digest('hex').slice(0, 8),
      `e${testInfo.repeatEachIndex}`,
      `r${testInfo.retry}`,
      randomUUID().replaceAll('-', '').slice(0, 8),
    ].join('-')
    const user: TestUser = { email: `e2e-${id}@example.test`, password: PASSWORD, displayName: 'Anna Testowa' }

    await use(user)

    // The test may have registered it through the UI: delete only that account and its data.
    await closePages(context)
    const localId = await findAccountId(user.email)
    if (localId) await deleteUserData(localId)
  },

  registeredUser: async ({ uniqueUser }, use) => {
    const account = await createAccount(uniqueUser)
    await use(account)
    // uniqueUser's teardown deletes the account by its e-mail.
  },

  consoleErrors: async ({ page }, use) => {
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() !== 'error') return
      // "Failed to load resource" carries no URL in its text; the location has it.
      const { url } = message.location()
      errors.push(url ? `${message.text()} (${url})` : message.text())
    })
    page.on('pageerror', (error) => errors.push(error.message))
    await use(errors)
  },
})

export { expect }

/**
 * Closes the test's pages before its data is removed (Issue #41). An open page
 * still holds a valid ID token: seeing its profile gone, the app would create
 * it again (the repair flow from #35) right after the clean-up.
 */
export async function closePages(context: BrowserContext): Promise<void> {
  for (const page of context.pages()) await page.close()
}

/** Signs in through the LOGIN form, which must already be on screen. */
export async function submitLogin(page: Page, user: Pick<TestUser, 'email' | 'password'>): Promise<void> {
  await loc.emailInput(page).fill(user.email)
  await loc.passwordInput(page).fill(user.password)
  await loc.loginSubmit(page).click()
}

/** Signs in from the LOGIN page and waits until the header shows the account. */
export async function logIn(page: Page, user: EmulatorAccount): Promise<void> {
  await page.goto('/auth/login')
  await submitLogin(page, user)
  // The menu button from 768 px, the profile photo link below (Issue #57).
  await expect(loc.accountButton(page).or(loc.profilePhotoLink(page)).filter({ visible: true })).toBeVisible()
}

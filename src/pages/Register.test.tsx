// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authService from '../services/authService'
import { anna, renderAuthPage, signedIn } from '../test/authTestUtils'
import type { RegisterResult } from '../types/auth'
import { AUTH_VALIDATION_MESSAGES as M } from '../utils/authSchemas'
import { AUTH_ERROR_MESSAGES, AuthError, PROFILE_UPDATE_ERROR_MESSAGE } from '../utils/authErrors'
import { PATHS } from '../utils/paths'
import { Register } from './Register'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

const register = vi.mocked(authService.register)

const renderRegister = (options?: Parameters<typeof renderAuthPage>[2]) =>
  renderAuthPage(<Register />, PATHS.register, options)

const nameInput = () => screen.getByLabelText('Imię')
const emailInput = () => screen.getByLabelText('E-mail')
const passwordInput = () => screen.getByLabelText('Hasło')
const confirmInput = () => screen.getByLabelText('Powtórz hasło')
const location = () => screen.getByTestId('location').textContent

interface Values {
  name?: string
  email?: string
  password?: string
  confirmPassword?: string
}

function fillIn({
  name = 'Anna',
  email = 'anna@example.com',
  password = 'Secret123!',
  confirmPassword = password,
}: Values = {}) {
  fireEvent.input(nameInput(), { target: { value: name } })
  fireEvent.input(emailInput(), { target: { value: email } })
  fireEvent.input(passwordInput(), { target: { value: password } })
  fireEvent.input(confirmInput(), { target: { value: confirmPassword } })
}

async function submit() {
  await act(async () => {
    fireEvent.submit(screen.getByRole('form'))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Register - page', () => {
  it('shows one heading, labelled fields with autocomplete, hints and the link to login', () => {
    renderRegister()

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Załóż konto' })).toBeInTheDocument()
    expect(nameInput()).toHaveAttribute('autocomplete', 'name')
    expect(emailInput()).toHaveAttribute('autocomplete', 'email')
    expect(passwordInput()).toHaveAttribute('autocomplete', 'new-password')
    expect(confirmInput()).toHaveAttribute('autocomplete', 'new-password')
    expect(nameInput()).toHaveAccessibleDescription('Widoczne dla innych użytkowników.')
    expect(emailInput()).toHaveAccessibleDescription('Nie pokazujemy go innym.')
    expect(screen.getByRole('link', { name: 'Zaloguj się' })).toHaveAttribute('href', PATHS.login)
    expect(document.title).toBe('Załóż konto – NÓW Marketplace')
    // Each password toggle names its own field.
    expect(screen.getByRole('button', { name: 'Pokaż hasło: Hasło' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Pokaż hasło: Powtórz hasło' })).toBeInTheDocument()
  })
})

describe('Register - validation', () => {
  it('shows every error next to its field and focuses the name', async () => {
    renderRegister()

    await submit()

    expect(nameInput()).toHaveAccessibleDescription(`Widoczne dla innych użytkowników. ${M.nameRequired}`)
    expect(emailInput()).toHaveAttribute('aria-invalid', 'true')
    expect(passwordInput()).toHaveAccessibleDescription(
      `Minimum 8 znaków, w tym wielka litera A–Z i znak specjalny. ${M.passwordTooShort}`,
    )
    expect(confirmInput()).toHaveAccessibleDescription(M.confirmRequired)
    expect(nameInput()).toHaveFocus()
    expect(register).not.toHaveBeenCalled()
  })

  it('checks the name length, the password length and that the passwords match', async () => {
    renderRegister()
    fillIn({ name: 'A', password: 'abc', confirmPassword: 'abd' })

    await submit()

    expect(nameInput()).toHaveAccessibleDescription(expect.stringContaining(M.nameLength))
    expect(passwordInput()).toHaveAccessibleDescription(expect.stringContaining(M.passwordTooShort))
    expect(confirmInput()).toHaveAccessibleDescription(M.passwordsDiffer)
    expect(emailInput()).not.toHaveAttribute('aria-invalid')
  })

  it.each([
    ['no uppercase letter', 'secret123!', M.passwordUppercase],
    ['no special character', 'Secret1234', M.passwordSpecial],
    ['only a character Firebase does not count as special', 'Secret123+', M.passwordSpecial],
  ])('rejects a password with %s and does not create the account', async (_case, password, message) => {
    renderRegister()
    fillIn({ password })

    await submit()

    expect(passwordInput()).toHaveAttribute('aria-invalid', 'true')
    expect(passwordInput()).toHaveAccessibleDescription(expect.stringContaining(message))
    expect(confirmInput()).not.toHaveAttribute('aria-invalid')
    expect(register).not.toHaveBeenCalled()
  })
})

describe('Register - submitting', () => {
  it('creates the account and goes to the profile with the name in the store', async () => {
    register.mockResolvedValue({ user: anna, displayNameError: null, firestoreError: null })
    const { store } = renderRegister()
    fillIn({ name: '  Anna ' })

    await submit()

    expect(register).toHaveBeenCalledWith('Anna', 'anna@example.com', 'Secret123!')
    await waitFor(() => expect(location()).toBe(PATHS.profile))
    expect(store.getState().auth.status).toBe('authenticated')
    expect(store.getState().auth.user).toEqual(anna)
    expect(store.getState().auth.error).toBeNull()
  })

  it('keeps the displayNameError warning in the store for the profile page', async () => {
    const result: RegisterResult = {
      user: { ...anna, displayName: null },
      displayNameError: PROFILE_UPDATE_ERROR_MESSAGE,
      firestoreError: null,
    }
    register.mockResolvedValue(result)
    const { store } = renderRegister()
    fillIn()

    await submit()

    await waitFor(() => expect(location()).toBe(PATHS.profile))
    expect(store.getState().auth.error).toBe(PROFILE_UPDATE_ERROR_MESSAGE)
  })

  it('sets profileStatus to error when firestoreError is returned', async () => {
    const result: RegisterResult = {
      user: anna,
      displayNameError: null,
      firestoreError: 'Nie udało się utworzyć profilu sprzedającego.',
    }
    register.mockResolvedValue(result)
    const { store } = renderRegister()
    fillIn()

    await submit()

    await waitFor(() => expect(location()).toBe(PATHS.profile))
    expect(store.getState().auth.profileStatus).toBe('error')
  })

  it('blocks the form while the account is being created', async () => {
    register.mockImplementation(() => new Promise(() => {}))
    renderRegister()
    fillIn()

    await submit()

    expect(screen.getByRole('button', { name: /Tworzenie konta/ })).toBeDisabled()
    expect(nameInput()).toBeDisabled()
    await submit()
    expect(register).toHaveBeenCalledTimes(1)
  })
})

describe('Register - Firebase errors', () => {
  it.each([AUTH_ERROR_MESSAGES.emailInUse, AUTH_ERROR_MESSAGES.weakPassword, AUTH_ERROR_MESSAGES.network])(
    'announces "%s" and stays on the page',
    async (message) => {
      register.mockRejectedValue(new AuthError(message, 'auth/x'))
      renderRegister()
      fillIn()

      await submit()

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(message)
      expect(nameInput()).toHaveFocus()
      expect(nameInput()).toHaveValue('Anna')
      expect(location()).toBe(PATHS.register)
    },
  )

  it('shows the generic message for an unexpected error', async () => {
    register.mockRejectedValue(new Error('Missing Firebase configuration'))
    renderRegister()
    fillIn()

    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(AUTH_ERROR_MESSAGES.unknown)
  })
})

describe('Register - signed-in user', () => {
  it('is redirected to the profile without seeing the form', () => {
    renderRegister({ auth: signedIn })

    expect(location()).toBe(PATHS.profile)
    expect(screen.queryByLabelText('Imię')).not.toBeInTheDocument()
  })
})

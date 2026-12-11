// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authService from '../services/authService'
import { anna, renderAuthPage, signedIn } from '../test/authTestUtils'
import { AUTH_VALIDATION_MESSAGES as M } from '../utils/authSchemas'
import { AUTH_ERROR_MESSAGES, AuthError } from '../utils/authErrors'
import { PATHS } from '../utils/paths'
import { returnState } from '../utils/returnLocation'
import { Login } from './Login'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

const login = vi.mocked(authService.login)

const renderLogin = (options?: Parameters<typeof renderAuthPage>[2]) =>
  renderAuthPage(<Login />, PATHS.login, options)

const emailInput = () => screen.getByLabelText('E-mail')
const passwordInput = () => screen.getByLabelText('Hasło')
const submitButton = () => screen.getByRole('button', { name: 'Zaloguj się' })
const location = () => screen.getByTestId('location').textContent

function fillIn(email: string, password: string) {
  fireEvent.input(emailInput(), { target: { value: email } })
  fireEvent.input(passwordInput(), { target: { value: password } })
}

async function submit() {
  await act(async () => {
    fireEvent.submit(screen.getByRole('form'))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Login - page', () => {
  it('shows one heading, labelled fields with autocomplete and the link to registration', () => {
    renderLogin()

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Zaloguj się' })).toBeInTheDocument()
    expect(emailInput()).toHaveAttribute('autocomplete', 'email')
    expect(emailInput()).toHaveAttribute('type', 'email')
    expect(passwordInput()).toHaveAttribute('autocomplete', 'current-password')
    expect(passwordInput()).toHaveAttribute('type', 'password')
    expect(screen.getByRole('link', { name: 'Załóż konto' })).toHaveAttribute('href', PATHS.register)
    expect(document.title).toBe('Zaloguj się – NÓW Marketplace')
  })

  it('shows and hides the password', () => {
    renderLogin()
    const toggle = screen.getByRole('button', { name: 'Pokaż hasło: Hasło' })

    fireEvent.click(toggle)
    expect(passwordInput()).toHaveAttribute('type', 'text')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(toggle)
    expect(passwordInput()).toHaveAttribute('type', 'password')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('Login - validation', () => {
  it('shows Polish errors next to the fields and focuses the first one', async () => {
    renderLogin()

    await submit()

    expect(emailInput()).toHaveAttribute('aria-invalid', 'true')
    expect(emailInput()).toHaveAccessibleDescription(M.emailRequired)
    expect(passwordInput()).toHaveAccessibleDescription(M.passwordRequired)
    expect(emailInput()).toHaveFocus()
    expect(login).not.toHaveBeenCalled()
  })

  it('rejects a malformed e-mail and clears the error once it is fixed', async () => {
    renderLogin()
    fillIn('anna@', 'secret123')

    await submit()
    expect(emailInput()).toHaveAccessibleDescription(M.emailInvalid)

    await act(async () => {
      fireEvent.input(emailInput(), { target: { value: 'anna@example.com' } })
    })
    expect(emailInput()).not.toHaveAttribute('aria-invalid')
    expect(emailInput()).not.toHaveAccessibleDescription()
  })
})

describe('Login - submitting', () => {
  it('signs in with the trimmed e-mail and goes to the home page', async () => {
    login.mockResolvedValue(anna)
    renderLogin()
    fillIn(' anna@example.com ', 'secret123')

    await submit()

    expect(login).toHaveBeenCalledWith('anna@example.com', 'secret123')
    await waitFor(() => expect(location()).toBe(PATHS.home))
  })

  it('goes back to the page the user came from (state.from)', async () => {
    login.mockResolvedValue(anna)
    renderLogin({ state: returnState({ pathname: '/favorites', search: '?sort=new' }) })
    fillIn('anna@example.com', 'secret123')

    await submit()

    await waitFor(() => expect(location()).toBe('/favorites?sort=new'))
  })

  it.each([
    ['another host', { from: { pathname: '//evil.example', search: '' } }],
    ['a backslash path', { from: { pathname: '/\\evil.example', search: '' } }],
    ['a malformed state', { from: 'https://evil.example' }],
  ])('ignores %s in state.from (no open redirect)', async (_case, state) => {
    login.mockResolvedValue(anna)
    renderLogin({ state })
    fillIn('anna@example.com', 'secret123')

    await submit()

    await waitFor(() => expect(location()).toBe(PATHS.home))
  })

  it('blocks the form while signing in and sends it only once', async () => {
    let finish: (user: typeof anna) => void = () => {}
    login.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    renderLogin()
    fillIn('anna@example.com', 'secret123')

    await submit()
    const busy = screen.getByRole('button', { name: /Logowanie/ })
    expect(busy).toBeDisabled()
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(emailInput()).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Logowanie…')

    await submit()
    expect(login).toHaveBeenCalledTimes(1)

    await act(async () => finish(anna))
    await waitFor(() => expect(location()).toBe(PATHS.home))
  })
})

describe('Login - Firebase errors', () => {
  it.each([
    AUTH_ERROR_MESSAGES.invalidCredentials,
    AUTH_ERROR_MESSAGES.tooManyRequests,
    AUTH_ERROR_MESSAGES.network,
  ])('announces "%s", keeps the values and moves focus back to the first field', async (message) => {
    login.mockRejectedValue(new AuthError(message, 'auth/x'))
    renderLogin()
    fillIn('anna@example.com', 'wrong')

    await submit()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(message)
    expect(emailInput()).toHaveFocus()
    expect(emailInput()).toHaveValue('anna@example.com')
    expect(submitButton()).toBeEnabled()
    expect(location()).toBe(PATHS.login)
  })

  it('removes the message when the form is sent again', async () => {
    login.mockRejectedValueOnce(new AuthError(AUTH_ERROR_MESSAGES.invalidCredentials, 'auth/x'))
    login.mockResolvedValueOnce(anna)
    renderLogin()
    fillIn('anna@example.com', 'wrong')
    await submit()
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await submit()

    await waitFor(() => expect(location()).toBe(PATHS.home))
  })
})

describe('Login - signed-in user', () => {
  it('shows a loading state, not the form, while the session is being checked', () => {
    renderLogin({ auth: { status: 'checking', user: null, error: null, profileStatus: 'unknown' } })

    expect(screen.getByRole('status')).toHaveTextContent('Sprawdzanie sesji…')
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
  })

  it('is redirected without seeing the form', () => {
    renderLogin({ auth: signedIn })

    expect(location()).toBe(PATHS.home)
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
  })

  it('is redirected to state.from when it is safe', () => {
    renderLogin({ auth: signedIn, state: returnState({ pathname: '/favorites', search: '' }) })

    expect(location()).toBe('/favorites')
  })
})

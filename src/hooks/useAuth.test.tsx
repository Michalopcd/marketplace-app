// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthState } from '../redux/slices/authSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as authService from '../services/authService'
import type { AuthUser } from '../types/auth'
import { AUTH_ERROR_MESSAGES, AuthError } from '../utils/authErrors'
import { useAuth } from './useAuth'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }
const signedOut: AuthState = { status: 'unauthenticated', user: null, error: null, profileStatus: 'unknown' }

function renderAuth(auth: AuthState = signedOut) {
  const store: AppStore = setupStore({ auth })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return { store, ...renderHook(() => useAuth(), { wrapper }) }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useAuth – state', () => {
  it('reads user, status and error from the store', () => {
    const { result } = renderAuth({ status: 'authenticated', user: anna, error: 'Błąd', profileStatus: 'ready' })

    expect(result.current).toMatchObject({
      user: anna,
      status: 'authenticated',
      error: 'Błąd',
      isAuthenticated: true,
      isChecking: false,
    })
  })

  it('reports "checking" while the session is unknown', () => {
    const { result } = renderAuth({ status: 'checking', user: null, error: null, profileStatus: 'unknown' })

    expect(result.current.isChecking).toBe(true)
    expect(result.current.isAuthenticated).toBe(false)
  })
})

describe('useAuth – actions', () => {
  it('register resolves with the result and updates the store', async () => {
    vi.mocked(authService.register).mockResolvedValue({ user: anna, displayNameError: null, firestoreError: null })
    const { result } = renderAuth()

    let outcome: unknown
    await act(async () => {
      outcome = await result.current.register('Anna', 'anna@example.com', 'secret123')
    })

    expect(outcome).toEqual({ user: anna, displayNameError: null, firestoreError: null })
    expect(result.current.user).toEqual(anna)
  })

  it('login rejects with the Polish message, so a form can react to it', async () => {
    vi.mocked(authService.login).mockRejectedValue(
      new AuthError(AUTH_ERROR_MESSAGES.invalidCredentials, 'auth/invalid-credential'),
    )
    const { result } = renderAuth()

    await act(async () => {
      await expect(result.current.login('anna@example.com', 'wrong')).rejects.toBe(
        AUTH_ERROR_MESSAGES.invalidCredentials,
      )
    })

    expect(result.current.error).toBe(AUTH_ERROR_MESSAGES.invalidCredentials)
  })

  it('logout signs the user out', async () => {
    vi.mocked(authService.logout).mockResolvedValue()
    const { result } = renderAuth({ status: 'authenticated', user: anna, error: null, profileStatus: 'ready' })

    await act(() => result.current.logout())

    expect(result.current.status).toBe('unauthenticated')
    expect(result.current.user).toBeNull()
  })

  it('clearError removes the message', () => {
    const { result } = renderAuth({ ...signedOut, error: 'Błąd' })

    act(() => result.current.clearError())

    expect(result.current.error).toBeNull()
  })
})

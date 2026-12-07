import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authService from '../../services/authService'
import type { AuthUser } from '../../types/auth'
import { AUTH_ERROR_MESSAGES, AuthError } from '../../utils/authErrors'
import { setupStore } from '../store'
import {
  AUTH_UNAVAILABLE_MESSAGE,
  authErrorCleared,
  authReducer,
  authStateChanged,
  authUnavailable,
  initialAuthState,
  loginUser,
  logoutUser,
  registerUser,
  selectAuthError,
  selectAuthStatus,
  selectCurrentUser,
  type AuthState,
} from './authSlice'

vi.mock('../../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

const register = vi.mocked(authService.register)
const login = vi.mocked(authService.login)
const logout = vi.mocked(authService.logout)

const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }
const annaWithoutName: AuthUser = { ...anna, displayName: null }
const signedIn: AuthState = { status: 'authenticated', user: anna, error: null }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('authSlice – initial state', () => {
  it('starts in "checking" until Firebase reports the session', () => {
    expect(authReducer(undefined, { type: '@@INIT' })).toEqual({
      status: 'checking',
      user: null,
      error: null,
    })
  })

  it('is registered in the store', () => {
    expect(setupStore().getState().auth).toEqual(initialAuthState)
  })
})

describe('authStateChanged', () => {
  it('signs the user in (e.g. a session restored after a page reload)', () => {
    expect(authReducer(initialAuthState, authStateChanged(anna))).toEqual(signedIn)
  })

  it('signs the user out when Firebase reports no user', () => {
    expect(authReducer(signedIn, authStateChanged(null))).toEqual({
      status: 'unauthenticated',
      user: null,
      error: null,
    })
  })

  it('does not erase a known name with a stale null for the same uid', () => {
    const state = authReducer(signedIn, authStateChanged(annaWithoutName))

    expect(state.user?.displayName).toBe('Anna')
  })

  it('takes every other field from the event', () => {
    const state = authReducer(
      signedIn,
      authStateChanged({ ...annaWithoutName, email: 'new@example.com' }),
    )

    expect(state.user).toEqual({ uid: 'uid-1', email: 'new@example.com', displayName: 'Anna' })
  })

  it('accepts a new name for the same uid', () => {
    const state = authReducer(signedIn, authStateChanged({ ...anna, displayName: 'Ania' }))

    expect(state.user?.displayName).toBe('Ania')
  })

  it('replaces the data of a different user, null name included', () => {
    const other: AuthUser = { uid: 'uid-2', email: 'bob@example.com', displayName: null }

    expect(authReducer(signedIn, authStateChanged(other)).user).toEqual(other)
  })

  it('keeps an error already shown (e.g. a profile warning after registration)', () => {
    const state = authReducer({ ...signedIn, error: 'Uwaga' }, authStateChanged(anna))

    expect(state.error).toBe('Uwaga')
  })

  it('keeps the profile warning and the name when the same user is reported without a name', () => {
    const warned: AuthState = { status: 'authenticated', user: anna, error: 'Nie zapisano imienia.' }

    expect(authReducer(warned, authStateChanged(annaWithoutName))).toEqual(warned)
  })

  it('clears the previous error on sign-out', () => {
    expect(authReducer({ ...signedIn, error: 'Uwaga' }, authStateChanged(null))).toEqual({
      status: 'unauthenticated',
      user: null,
      error: null,
    })
  })

  it('clears the error of the previous user when another user signs in', () => {
    const other: AuthUser = { uid: 'uid-2', email: 'bob@example.com', displayName: 'Bob' }

    expect(authReducer({ ...signedIn, error: 'Uwaga' }, authStateChanged(other))).toEqual({
      status: 'authenticated',
      user: other,
      error: null,
    })
  })

  it('clears an error left from a signed-out state when a user signs in', () => {
    const state = authReducer(
      { status: 'unauthenticated', user: null, error: 'Stary błąd' },
      authStateChanged(anna),
    )

    expect(state).toEqual(signedIn)
  })
})

describe('authUnavailable and authErrorCleared', () => {
  it('ends "checking" as signed out with a message when auth cannot start', () => {
    expect(authReducer(initialAuthState, authUnavailable())).toEqual({
      status: 'unauthenticated',
      user: null,
      error: AUTH_UNAVAILABLE_MESSAGE,
    })
  })

  it('clears the error', () => {
    expect(authReducer({ ...signedIn, error: 'Błąd' }, authErrorCleared()).error).toBeNull()
  })
})

describe('registerUser', () => {
  it('stores the user with the name returned by the service', async () => {
    register.mockResolvedValue({ user: anna, profileError: null })
    const store = setupStore()

    const result = await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(register).toHaveBeenCalledWith('Anna', 'anna@example.com', 'secret123')
    expect(result.payload).toEqual({ user: anna, profileError: null })
    expect(store.getState().auth).toEqual(signedIn)
  })

  it('keeps the name when the listener reports the new user first, without a name', async () => {
    const store = setupStore()
    register.mockImplementation(async () => {
      // What Firebase does: onAuthStateChanged fires before updateProfile finishes.
      store.dispatch(authStateChanged(annaWithoutName))
      return { user: anna, profileError: null }
    })

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(selectCurrentUser(store.getState())?.displayName).toBe('Anna')
  })

  it('keeps the name when the listener reports the new user after fulfilled', async () => {
    register.mockResolvedValue({ user: anna, profileError: null })
    const store = setupStore()

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))
    store.dispatch(authStateChanged(annaWithoutName))

    expect(selectCurrentUser(store.getState())?.displayName).toBe('Anna')
  })

  it('signs the user in and shows the warning when the name could not be saved', async () => {
    register.mockResolvedValue({ user: annaWithoutName, profileError: 'Nie zapisano imienia.' })
    const store = setupStore()

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(store.getState().auth).toEqual({
      status: 'authenticated',
      user: annaWithoutName,
      error: 'Nie zapisano imienia.',
    })
  })

  it('stores the Polish message of a failed registration', async () => {
    register.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.emailInUse, 'auth/email-already-in-use'))
    const store = setupStore({ auth: { status: 'unauthenticated', user: null, error: null } })

    const result = await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(result.payload).toBe(AUTH_ERROR_MESSAGES.emailInUse)
    expect(store.getState().auth).toEqual({
      status: 'unauthenticated',
      user: null,
      error: AUTH_ERROR_MESSAGES.emailInUse,
    })
  })
})

describe('loginUser', () => {
  it('clears the previous error when a new attempt starts', () => {
    const state = authReducer(
      { status: 'unauthenticated', user: null, error: 'Stary błąd' },
      loginUser.pending('request-id', { email: 'a@b.pl', password: 'x' }),
    )

    expect(state.error).toBeNull()
    expect(state.status).toBe('unauthenticated')
  })

  it('signs the user in', async () => {
    login.mockResolvedValue(anna)
    const store = setupStore()

    await store.dispatch(loginUser({ email: 'anna@example.com', password: 'secret123' }))

    expect(login).toHaveBeenCalledWith('anna@example.com', 'secret123')
    expect(store.getState().auth).toEqual(signedIn)
  })

  it('stores the generic message for wrong credentials', async () => {
    login.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.invalidCredentials, 'auth/invalid-credential'))
    const store = setupStore()

    await store.dispatch(loginUser({ email: 'anna@example.com', password: 'wrong' }))

    expect(selectAuthError(store.getState())).toBe(AUTH_ERROR_MESSAGES.invalidCredentials)
    expect(selectCurrentUser(store.getState())).toBeNull()
  })

  it('falls back to the generic message for an unexpected error', async () => {
    login.mockRejectedValue(new Error('Missing Firebase configuration'))
    const store = setupStore()

    const result = await store.dispatch(loginUser({ email: 'anna@example.com', password: 'secret123' }))

    expect(result.payload).toBe(AUTH_ERROR_MESSAGES.unknown)
    expect(selectAuthError(store.getState())).toBe(AUTH_ERROR_MESSAGES.unknown)
  })
})

describe('logoutUser', () => {
  it('clears the user and sets "unauthenticated"', async () => {
    logout.mockResolvedValue()
    const store = setupStore({ auth: signedIn })

    await store.dispatch(logoutUser())

    expect(logout).toHaveBeenCalledTimes(1)
    expect(store.getState().auth).toEqual({ status: 'unauthenticated', user: null, error: null })
  })

  it('keeps the user signed in and stores the message when logout fails', async () => {
    logout.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.network, 'auth/network-request-failed'))
    const store = setupStore({ auth: signedIn })

    await store.dispatch(logoutUser())

    expect(store.getState().auth).toEqual({ ...signedIn, error: AUTH_ERROR_MESSAGES.network })
  })
})

describe('rejected without a message', () => {
  // E.g. an error thrown outside the thunk body: RTK rejects without a payload.
  it.each([
    ['registerUser', registerUser.rejected(new Error('x'), 'id', { name: 'A', email: 'a@b.pl', password: 'x' })],
    ['loginUser', loginUser.rejected(new Error('x'), 'id', { email: 'a@b.pl', password: 'x' })],
    ['logoutUser', logoutUser.rejected(new Error('x'), 'id')],
  ])('%s falls back to the generic message', (_name, action) => {
    expect(authReducer(signedIn, action).error).toBe(AUTH_ERROR_MESSAGES.unknown)
  })
})

describe('selectors', () => {
  it('read status, user and error', () => {
    const state = { auth: { ...signedIn, error: 'Błąd' } }

    expect(selectAuthStatus(state)).toBe('authenticated')
    expect(selectCurrentUser(state)).toEqual(anna)
    expect(selectAuthError(state)).toBe('Błąd')
  })
})

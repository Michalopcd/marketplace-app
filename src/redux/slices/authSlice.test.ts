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
  profileStatusChanged,
  registerUser,
  retryProfileCreation,
  selectAuthError,
  sessionProfileUpdated,
  selectAuthStatus,
  selectIsProfileConfirmed,
  selectCurrentUser,
  selectProfileStatus,
  type AuthState,
} from './authSlice'

vi.mock('../../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

vi.mock('../../services/usersService', () => ({
  ensureUserProfile: vi.fn().mockResolvedValue(null),
}))

const register = vi.mocked(authService.register)
const login = vi.mocked(authService.login)
const logout = vi.mocked(authService.logout)

const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }
const annaWithoutName: AuthUser = { ...anna, displayName: null }
const signedIn: AuthState = { status: 'authenticated', user: anna, error: null, profileStatus: 'unknown' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('authSlice – initial state', () => {
  it('starts in "checking" until Firebase reports the session', () => {
    expect(authReducer(undefined, { type: '@@INIT' })).toEqual({
      status: 'checking',
      user: null,
      error: null,
      profileStatus: 'unknown',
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
      profileStatus: 'unknown',
    })
  })

  it('resets profileStatus on sign-out', () => {
    const state = authReducer(
      { ...signedIn, profileStatus: 'ready' },
      authStateChanged(null),
    )
    expect(state.profileStatus).toBe('unknown')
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
    const warned: AuthState = { ...signedIn, user: anna, error: 'Nie zapisano imienia.' }
    expect(authReducer(warned, authStateChanged(annaWithoutName))).toEqual(warned)
  })

  it('clears the previous error on sign-out', () => {
    expect(authReducer({ ...signedIn, error: 'Uwaga' }, authStateChanged(null))).toEqual({
      status: 'unauthenticated',
      user: null,
      error: null,
      profileStatus: 'unknown',
    })
  })

  it('clears the error of the previous user when another user signs in', () => {
    const other: AuthUser = { uid: 'uid-2', email: 'bob@example.com', displayName: 'Bob' }
    expect(authReducer({ ...signedIn, error: 'Uwaga' }, authStateChanged(other))).toEqual({
      status: 'authenticated',
      user: other,
      error: null,
      profileStatus: 'unknown',
    })
  })

  it('clears an error left from a signed-out state when a user signs in', () => {
    const state = authReducer(
      { status: 'unauthenticated', user: null, error: 'Stary błąd', profileStatus: 'unknown' },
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
      profileStatus: 'unknown',
    })
  })

  it('clears the error', () => {
    expect(authReducer({ ...signedIn, error: 'Błąd' }, authErrorCleared()).error).toBeNull()
  })
})

/** One profile check of the auth listener: `checking` first, then its result. */
const check = (result: Parameters<typeof profileStatusChanged>[0]['result'], checkId = 'c1', uid = anna.uid) =>
  profileStatusChanged({ uid, checkId, result })

describe('profileStatusChanged', () => {
  it('sets profileStatus to checking', () => {
    const state = authReducer(signedIn, check('checking'))
    expect(state.profileStatus).toBe('checking')
  })

  it('takes the result of the current check: ready, error (Firestore) or missing', () => {
    const checking = authReducer(signedIn, check('checking'))
    expect(authReducer(checking, check('ready')).profileStatus).toBe('ready')
    expect(authReducer(checking, check('error')).profileStatus).toBe('error')
    expect(authReducer(checking, check('missing')).profileStatus).toBe('missing')
  })
})

describe('profile check race (Issue #67)', () => {
  const bob: AuthUser = { uid: 'uid-2', email: 'bob@example.com', displayName: 'Bob' }
  const registered = { type: registerUser.fulfilled.type, payload: { user: anna, displayNameError: null, firestoreError: null } }

  it('a late "missing" does not overwrite "ready" set by the registration', () => {
    let state = authReducer(signedIn, check('checking'))
    state = authReducer(state, registered)
    expect(state.profileStatus).toBe('ready')

    state = authReducer(state, check('missing'))
    expect(state.profileStatus).toBe('ready')
  })

  it('ignores the result of an older check (stale checkId)', () => {
    let state = authReducer(signedIn, check('checking', 'c1'))
    state = authReducer(state, check('checking', 'c2'))
    state = authReducer(state, check('missing', 'c1'))
    expect(state.profileStatus).toBe('checking')
    expect(authReducer(state, check('ready', 'c2')).profileStatus).toBe('ready')
  })

  it("ignores a check of another account, also its 'checking'", () => {
    let state = authReducer(signedIn, check('checking', 'c1'))
    state = authReducer(state, authStateChanged(bob))
    expect(authReducer(state, check('missing', 'c1', anna.uid)).profileStatus).toBe('unknown')
    expect(authReducer(state, check('checking', 'c9', anna.uid)).profileStatus).toBe('unknown')
  })

  it('sign-out and sign-in again to the same account do not bring back the old result', () => {
    let state = authReducer(signedIn, check('checking', 'c1'))
    state = authReducer(state, authStateChanged(null))
    state = authReducer(state, authStateChanged(anna))
    state = authReducer(state, check('checking', 'c2'))

    state = authReducer(state, check('missing', 'c1'))
    expect(state.profileStatus).toBe('checking')
    expect(authReducer(state, check('ready', 'c2')).profileStatus).toBe('ready')
  })

  it('a really missing profile (no registration) still ends in "missing"', () => {
    const state = authReducer(authReducer(signedIn, check('checking')), check('missing'))
    expect(state.profileStatus).toBe('missing')
  })

  it('a failed registration save stays "error"; a late check cannot hide it', () => {
    let state = authReducer(signedIn, check('checking'))
    state = authReducer(state, { ...registered, payload: { ...registered.payload, firestoreError: 'x' } })
    state = authReducer(state, check('ready'))
    expect(state.profileStatus).toBe('error')
  })

  it('confirms the profile for this account after registration or a repair, and forgets it on sign-out (D2)', async () => {
    const afterRegistration = authReducer(signedIn, registered)
    expect(selectIsProfileConfirmed({ auth: afterRegistration }, anna.uid)).toBe(true)
    expect(selectIsProfileConfirmed({ auth: afterRegistration }, bob.uid)).toBe(false)

    const failed = authReducer(signedIn, { ...registered, payload: { ...registered.payload, firestoreError: 'x' } })
    expect(selectIsProfileConfirmed({ auth: failed }, anna.uid)).toBe(false)

    const signedOutAgain = authReducer(afterRegistration, authStateChanged(null))
    expect(selectIsProfileConfirmed({ auth: authReducer(signedOutAgain, authStateChanged(anna)) }, anna.uid)).toBe(false)
    const otherAccount = authReducer(afterRegistration, authStateChanged(bob))
    expect(selectIsProfileConfirmed({ auth: otherAccount }, anna.uid)).toBe(false)

    const store = setupStore({ auth: { ...signedIn, profileStatus: 'missing' } })
    await store.dispatch(retryProfileCreation('Anna'))
    expect(selectIsProfileConfirmed(store.getState(), anna.uid)).toBe(true)
  })

  it('a check that was running during a successful repair cannot undo it', async () => {
    const store = setupStore({ auth: { ...signedIn, profileStatus: 'missing' } })
    store.dispatch(check('checking', 'c2'))
    await store.dispatch(retryProfileCreation('Anna'))
    store.dispatch(check('missing', 'c2'))
    expect(store.getState().auth.profileStatus).toBe('ready')
  })
})

describe('registerUser', () => {
  it('stores the user with the name returned by the service', async () => {
    register.mockResolvedValue({ user: anna, displayNameError: null, firestoreError: null })
    const store = setupStore()

    const result = await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(register).toHaveBeenCalledWith('Anna', 'anna@example.com', 'secret123')
    expect(result.payload).toEqual({ user: anna, displayNameError: null, firestoreError: null })
    expect(store.getState().auth.status).toBe('authenticated')
    expect(store.getState().auth.user).toEqual(anna)
    expect(store.getState().auth.profileStatus).toBe('ready')
  })

  it('sets profileStatus to error when firestoreError is returned', async () => {
    register.mockResolvedValue({
      user: annaWithoutName,
      displayNameError: null,
      firestoreError: 'Nie udało się utworzyć profilu sprzedającego.',
    })
    const store = setupStore()

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(store.getState().auth.profileStatus).toBe('error')
  })

  it('shows displayNameError as state.error', async () => {
    register.mockResolvedValue({
      user: annaWithoutName,
      displayNameError: 'Nie zapisano imienia.',
      firestoreError: null,
    })
    const store = setupStore()

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))

    expect(store.getState().auth.error).toBe('Nie zapisano imienia.')
    expect(store.getState().auth.profileStatus).toBe('ready')
  })

  it('keeps the name when the listener reports the new user first, without a name', async () => {
    const store = setupStore()
    register.mockImplementation(async () => {
      store.dispatch(authStateChanged(annaWithoutName))
      return { user: anna, displayNameError: null, firestoreError: null }
    })

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))
    expect(selectCurrentUser(store.getState())?.displayName).toBe('Anna')
  })

  it('keeps the name when the listener reports the new user after fulfilled', async () => {
    register.mockResolvedValue({ user: anna, displayNameError: null, firestoreError: null })
    const store = setupStore()

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))
    store.dispatch(authStateChanged(annaWithoutName))
    expect(selectCurrentUser(store.getState())?.displayName).toBe('Anna')
  })

  it('signs the user in and shows the warning when the name could not be saved', async () => {
    register.mockResolvedValue({ user: annaWithoutName, displayNameError: 'Nie zapisano imienia.', firestoreError: null })
    const store = setupStore()

    await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))
    expect(store.getState().auth.status).toBe('authenticated')
    expect(store.getState().auth.error).toBe('Nie zapisano imienia.')
  })

  it('stores the Polish message of a failed registration', async () => {
    register.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.emailInUse, 'auth/email-already-in-use'))
    const store = setupStore({ auth: { status: 'unauthenticated', user: null, error: null, profileStatus: 'unknown' } })

    const result = await store.dispatch(registerUser({ name: 'Anna', email: anna.email!, password: 'secret123' }))
    expect(result.payload).toBe(AUTH_ERROR_MESSAGES.emailInUse)
  })
})

describe('retryProfileCreation', () => {
  it('sets profileStatus to repairing then ready on success', async () => {
    const store = setupStore({ auth: { ...signedIn, profileStatus: 'error' } })

    const promise = store.dispatch(retryProfileCreation('Anna'))
    expect(store.getState().auth.profileStatus).toBe('repairing')

    await promise
    expect(store.getState().auth.profileStatus).toBe('ready')
  })

  it('sets profileStatus to error on failure', async () => {
    const { ensureUserProfile } = await import('../../services/usersService')
    vi.mocked(ensureUserProfile).mockRejectedValueOnce(new Error('Firestore down'))

    const store = setupStore({ auth: { ...signedIn, profileStatus: 'missing' } })
    await store.dispatch(retryProfileCreation('Anna'))

    expect(store.getState().auth.profileStatus).toBe('error')
  })

  it('rejects when user is not signed in', async () => {
    const store = setupStore({ auth: initialAuthState })
    const result = await store.dispatch(retryProfileCreation('Anna'))

    expect(result.type).toContain('rejected')
  })

  it('ignores a stale fulfilled when user signed out during retry', async () => {
    const { ensureUserProfile } = await import('../../services/usersService')
    vi.mocked(ensureUserProfile).mockImplementation(async () => {
      store.dispatch(authStateChanged(null))
      return 'https://img/a.webp'
    })

    const store = setupStore({ auth: { ...signedIn, profileStatus: 'error' } })
    await store.dispatch(retryProfileCreation('Anna'))

    expect(store.getState().auth.profileStatus).toBe('unknown')
    expect(store.getState().auth.avatarUrl).toBeUndefined()
  })

  it('ignores a stale rejected when a different user signed in during retry', async () => {
    const { ensureUserProfile } = await import('../../services/usersService')
    const bob: AuthUser = { uid: 'uid-2', email: 'bob@example.com', displayName: 'Bob' }
    vi.mocked(ensureUserProfile).mockImplementation(async () => {
      store.dispatch(authStateChanged(bob))
      throw new Error('Firestore down')
    })

    const store = setupStore({ auth: { ...signedIn, profileStatus: 'error' } })
    await store.dispatch(retryProfileCreation('Anna'))

    expect(store.getState().auth.profileStatus).not.toBe('error')
  })
})

describe('profileStatusChanged during repairing', () => {
  it('ignores profileStatusChanged when manual repair is in progress', () => {
    const state = authReducer({ ...signedIn, profileStatus: 'repairing' }, check('checking'))
    expect(authReducer(state, check('ready')).profileStatus).toBe('repairing')
  })

  it('allows profileStatusChanged when not repairing', () => {
    const state = authReducer(authReducer(signedIn, check('checking')), check('ready'))
    expect(state.profileStatus).toBe('ready')
  })
})

describe('loginUser', () => {
  it('clears the previous error when a new attempt starts', () => {
    const state = authReducer(
      { status: 'unauthenticated', user: null, error: 'Stary błąd', profileStatus: 'unknown' },
      loginUser.pending('request-id', { email: 'a@b.pl', password: 'x' }),
    )
    expect(state.error).toBeNull()
    expect(state.status).toBe('unauthenticated')
  })

  it('signs the user in', async () => {
    login.mockResolvedValue(anna)
    const store = setupStore()

    await store.dispatch(loginUser({ email: 'anna@example.com', password: 'secret123' }))
    expect(store.getState().auth.status).toBe('authenticated')
    expect(store.getState().auth.user).toEqual(anna)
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
    expect(store.getState().auth).toEqual({
      status: 'unauthenticated',
      user: null,
      error: null,
      profileStatus: 'unknown',
    })
  })

  it('keeps the user signed in and stores the message when logout fails', async () => {
    logout.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.network, 'auth/network-request-failed'))
    const store = setupStore({ auth: signedIn })

    await store.dispatch(logoutUser())
    expect(store.getState().auth.error).toBe(AUTH_ERROR_MESSAGES.network)
  })
})

describe('rejected without a message', () => {
  it.each([
    ['registerUser', registerUser.rejected(new Error('x'), 'id', { name: 'A', email: 'a@b.pl', password: 'x' })],
    ['loginUser', loginUser.rejected(new Error('x'), 'id', { email: 'a@b.pl', password: 'x' })],
    ['logoutUser', logoutUser.rejected(new Error('x'), 'id')],
  ])('%s falls back to the generic message', (_name, action) => {
    expect(authReducer(signedIn, action).error).toBe(AUTH_ERROR_MESSAGES.unknown)
  })
})

describe('selectors', () => {
  it('read status, user, error and profileStatus', () => {
    const state = { auth: { ...signedIn, error: 'Błąd', profileStatus: 'ready' as const } }

    expect(selectAuthStatus(state)).toBe('authenticated')
    expect(selectCurrentUser(state)).toEqual(anna)
    expect(selectAuthError(state)).toBe('Błąd')
    expect(selectProfileStatus(state)).toBe('ready')
  })
})

describe('sessionProfileUpdated (Issue #57)', () => {
  it('changes the name and photo of the signed-in user', () => {
    const state = authReducer(signedIn, sessionProfileUpdated({ uid: anna.uid, displayName: 'Ola', avatarUrl: 'https://img/a.webp' }))
    expect(state.user).toEqual({ ...anna, displayName: 'Ola' })
    expect(state.avatarUrl).toBe('https://img/a.webp')
  })

  it('removes the photo with null and keeps fields that were not given', () => {
    const withPhoto = authReducer(signedIn, sessionProfileUpdated({ uid: anna.uid, avatarUrl: 'https://img/a.webp' }))
    expect(authReducer(withPhoto, sessionProfileUpdated({ uid: anna.uid, displayName: 'Ola' })).avatarUrl).toBe('https://img/a.webp')
    const state = authReducer(withPhoto, sessionProfileUpdated({ uid: anna.uid, avatarUrl: null }))
    expect(state.avatarUrl).toBeNull()
    expect(state.user).toEqual(anna)
  })

  it('does nothing when nobody is signed in', () => {
    const state = authReducer(initialAuthState, sessionProfileUpdated({ uid: anna.uid, displayName: 'Ola' }))
    expect(state).toEqual(initialAuthState)
  })

  it('ignores a save of another account (the session changed meanwhile, code review #57)', () => {
    const state = authReducer(signedIn, sessionProfileUpdated({ uid: 'uid-other', displayName: 'Ola', avatarUrl: null }))
    expect(state).toEqual(signedIn)
  })

  it('keeps a session name that Firebase has not reported yet', () => {
    const renamed = authReducer(signedIn, sessionProfileUpdated({ uid: anna.uid, displayName: 'Ola' }))
    const state = authReducer(renamed, authStateChanged({ ...anna, displayName: null }))
    expect(state.user?.displayName).toBe('Ola')
  })
})

describe('photo of the signed-in user (Issue #84)', () => {
  const PHOTO = 'https://img/a.webp'
  const check = (result: 'checking' | 'ready', avatarUrl?: string | null, uid = anna.uid) =>
    profileStatusChanged({ uid, checkId: 'c1', result, avatarUrl })
  const checking = authReducer({ ...signedIn, profileStatus: 'unknown' }, check('checking'))

  it('comes from the profile check', () => {
    expect(authReducer(checking, check('ready', PHOTO)).avatarUrl).toBe(PHOTO)
  })

  it('stays when Firebase reports the same account again', () => {
    const withPhoto = authReducer(checking, check('ready', PHOTO))
    expect(authReducer(withPhoto, authStateChanged(anna)).avatarUrl).toBe(PHOTO)
  })

  it.each([
    ['another account signs in', authStateChanged({ ...anna, uid: 'uid-2' })],
    ['the user signs out', authStateChanged(null)],
  ])('is forgotten when %s', (_, action) => {
    const withPhoto = authReducer(checking, check('ready', PHOTO))
    expect(authReducer(withPhoto, action).avatarUrl).toBeUndefined()
  })

  it.each([['new.webp'], [null]])('a check that started before a save does not bring the old one back (%s)', (saved) => {
    const afterSave = authReducer(checking, sessionProfileUpdated({ uid: anna.uid, avatarUrl: saved }))
    expect(authReducer(afterSave, check('ready', PHOTO)).avatarUrl).toBe(saved)
  })

  it('a late check of the previous account changes nothing', () => {
    const other = authReducer(checking, authStateChanged({ ...anna, uid: 'uid-2' }))
    expect(authReducer(other, check('ready', PHOTO)).avatarUrl).toBeUndefined()
  })

  it('comes from a retry that found the profile after a failed check', async () => {
    const { ensureUserProfile } = await import('../../services/usersService')
    vi.mocked(ensureUserProfile).mockResolvedValueOnce(PHOTO)
    const store = setupStore({ auth: { ...signedIn, profileStatus: 'error' } })
    await store.dispatch(retryProfileCreation('Anna'))
    expect(store.getState().auth).toMatchObject({ profileStatus: 'ready', avatarUrl: PHOTO })
  })
})

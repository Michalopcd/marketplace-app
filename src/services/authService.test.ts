import type { User, UserCredential } from 'firebase/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_ERROR_MESSAGES, AuthError, PROFILE_UPDATE_ERROR_MESSAGE } from '../utils/authErrors'
import { login, logout, register, subscribeToAuthChanges, updateSessionProfile } from './authService'

const fakeAuth = { name: 'fake-auth' }
const getFirebaseAuth = vi.hoisted(() => vi.fn())

vi.mock('./firebase', () => ({ getFirebaseAuth }))
vi.mock('./usersService', () => ({ ensureUserProfile: vi.fn().mockResolvedValue(undefined) }))

vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(),
  onAuthStateChanged: vi.fn(),
}))

const firebaseAuth = await import('firebase/auth')
const createUser = vi.mocked(firebaseAuth.createUserWithEmailAndPassword)
const signIn = vi.mocked(firebaseAuth.signInWithEmailAndPassword)
const signOut = vi.mocked(firebaseAuth.signOut)
const updateProfile = vi.mocked(firebaseAuth.updateProfile)
const onAuthStateChanged = vi.mocked(firebaseAuth.onAuthStateChanged)

/** A Firebase `User` with more fields than the app needs, to prove they are dropped. */
function fakeUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'uid-1',
    email: 'anna@example.com',
    displayName: null,
    emailVerified: false,
    phoneNumber: null,
    photoURL: null,
    providerId: 'firebase',
    getIdToken: vi.fn(),
    ...overrides,
  } as unknown as User
}

const credentialFor = (user: User) => ({ user }) as UserCredential
const firebaseError = (code: string) => Object.assign(new Error(code), { code })

beforeEach(() => {
  vi.clearAllMocks()
  getFirebaseAuth.mockReturnValue(fakeAuth)
})

describe('configuration errors', () => {
  it('are not hidden behind the generic user message', async () => {
    getFirebaseAuth.mockImplementation(() => {
      throw new Error('Missing Firebase configuration: VITE_FIREBASE_API_KEY. See .env.example.')
    })

    await expect(register('Anna', 'anna@example.com', 'secret123')).rejects.toThrow(
      'Missing Firebase configuration',
    )
    await expect(login('anna@example.com', 'secret123')).rejects.toThrow(
      'Missing Firebase configuration',
    )
    await expect(logout()).rejects.toThrow('Missing Firebase configuration')
  })
})

describe('register', () => {
  it('creates the account, then saves the name, in that order', async () => {
    const user = fakeUser()
    createUser.mockResolvedValue(credentialFor(user))
    updateProfile.mockResolvedValue()

    await register('Anna', 'anna@example.com', 'secret123')

    expect(createUser).toHaveBeenCalledWith(fakeAuth, 'anna@example.com', 'secret123')
    expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Anna' })
    expect(createUser.mock.invocationCallOrder[0]).toBeLessThan(
      updateProfile.mock.invocationCallOrder[0],
    )
  })

  it('returns the user with displayName already set (no wait for onAuthStateChanged)', async () => {
    createUser.mockResolvedValue(credentialFor(fakeUser()))
    updateProfile.mockResolvedValue()

    await expect(register('Anna', 'anna@example.com', 'secret123')).resolves.toEqual({
      user: { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' },
      displayNameError: null,
      firestoreError: null,
    })
  })

  it('trims the name and the e-mail, but never the password', async () => {
    const user = fakeUser()
    createUser.mockResolvedValue(credentialFor(user))
    updateProfile.mockResolvedValue()

    const result = await register('  Anna  ', ' anna@example.com ', ' secret123 ')

    expect(createUser).toHaveBeenCalledWith(fakeAuth, 'anna@example.com', ' secret123 ')
    expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Anna' })
    expect(result.user.displayName).toBe('Anna')
  })

  it('keeps the account and reports the error when the name cannot be saved', async () => {
    createUser.mockResolvedValue(credentialFor(fakeUser()))
    updateProfile.mockRejectedValue(firebaseError('auth/network-request-failed'))

    await expect(register('Anna', 'anna@example.com', 'secret123')).resolves.toEqual({
      user: { uid: 'uid-1', email: 'anna@example.com', displayName: null },
      displayNameError: PROFILE_UPDATE_ERROR_MESSAGE,
      firestoreError: null,
    })
  })

  it('reports Firestore error separately from displayName error', async () => {
    createUser.mockResolvedValue(credentialFor(fakeUser()))
    updateProfile.mockResolvedValue()
    const { ensureUserProfile } = await import('./usersService')
    vi.mocked(ensureUserProfile).mockRejectedValueOnce(new Error('Firestore down'))

    const result = await register('Anna', 'anna@example.com', 'secret123')

    expect(result.displayNameError).toBeNull()
    expect(result.firestoreError).toBe('Nie udało się utworzyć profilu sprzedającego.')
  })

  it('throws an AuthError with a Polish message when the account cannot be created', async () => {
    createUser.mockRejectedValue(firebaseError('auth/email-already-in-use'))

    const error = await register('Anna', 'anna@example.com', 'secret123').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AuthError)
    expect(error).toMatchObject({
      message: AUTH_ERROR_MESSAGES.emailInUse,
      code: 'auth/email-already-in-use',
    })
    expect(updateProfile).not.toHaveBeenCalled()
  })
})

describe('login', () => {
  it('signs in and returns only the serializable AuthUser', async () => {
    signIn.mockResolvedValue(credentialFor(fakeUser({ displayName: 'Anna' })))

    const user = await login(' anna@example.com ', 'secret123')

    expect(signIn).toHaveBeenCalledWith(fakeAuth, 'anna@example.com', 'secret123')
    expect(user).toEqual({ uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' })
    expect(JSON.parse(JSON.stringify(user))).toEqual(user)
  })

  it('throws one generic message for wrong credentials', async () => {
    signIn.mockRejectedValue(firebaseError('auth/user-not-found'))

    await expect(login('anna@example.com', 'wrong')).rejects.toThrow(
      AUTH_ERROR_MESSAGES.invalidCredentials,
    )
  })
})

describe('logout', () => {
  it('signs out of Firebase', async () => {
    signOut.mockResolvedValue()

    await logout()

    expect(signOut).toHaveBeenCalledWith(fakeAuth)
  })

  it('throws an AuthError when signing out fails', async () => {
    signOut.mockRejectedValue(firebaseError('auth/network-request-failed'))

    await expect(logout()).rejects.toThrow(AUTH_ERROR_MESSAGES.network)
  })
})

describe('subscribeToAuthChanges', () => {
  it('maps the Firebase user to AuthUser and null to null', () => {
    const callback = vi.fn()
    subscribeToAuthChanges(callback)
    const listener = onAuthStateChanged.mock.calls[0][1] as (user: User | null) => void

    listener(fakeUser({ displayName: 'Anna' }))
    listener(null)

    expect(onAuthStateChanged).toHaveBeenCalledWith(fakeAuth,expect.any(Function),undefined,)
    expect(callback).toHaveBeenNthCalledWith(1, {
      uid: 'uid-1',
      email: 'anna@example.com',
      displayName: 'Anna',
    })
    expect(callback).toHaveBeenNthCalledWith(2, null)
  })

  it('returns the function that stops listening', () => {
    const unsubscribe = vi.fn()
    onAuthStateChanged.mockReturnValue(unsubscribe)

    subscribeToAuthChanges(vi.fn())()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})

describe('session profile (Issue #57)', () => {
  it('keeps the Auth photo of a signed-in user', async () => {
    signIn.mockResolvedValue(credentialFor(fakeUser({ displayName: 'Anna', photoURL: 'https://img/a.webp' })))
    await expect(login('anna@example.com', 'secret123')).resolves.toEqual({
      uid: 'uid-1',
      email: 'anna@example.com',
      displayName: 'Anna',
      photoURL: 'https://img/a.webp',
    })
  })

  it('leaves photoURL out when the account has no photo', async () => {
    signIn.mockResolvedValue(credentialFor(fakeUser({ displayName: 'Anna' })))
    expect(await login('anna@example.com', 'secret123')).not.toHaveProperty('photoURL')
  })

  it('saves the new name and photo on the signed-in Firebase user', async () => {
    const current = fakeUser()
    getFirebaseAuth.mockReturnValue({ ...fakeAuth, currentUser: current })
    updateProfile.mockResolvedValue()

    await updateSessionProfile('uid-1', { displayName: 'Ola', photoURL: null })

    expect(updateProfile).toHaveBeenCalledWith(current, { displayName: 'Ola', photoURL: null })
  })

  it('fails when nobody is signed in', async () => {
    getFirebaseAuth.mockReturnValue({ ...fakeAuth, currentUser: null })
    await expect(updateSessionProfile('uid-1', { displayName: 'Ola' })).rejects.toThrow()
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('does not touch another account that signed in meanwhile (code review #57)', async () => {
    getFirebaseAuth.mockReturnValue({ ...fakeAuth, currentUser: fakeUser({ uid: 'uid-2' }) })
    await expect(updateSessionProfile('uid-1', { displayName: 'Ola' })).rejects.toThrow()
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('passes Firebase errors to the caller', async () => {
    getFirebaseAuth.mockReturnValue({ ...fakeAuth, currentUser: fakeUser() })
    updateProfile.mockRejectedValue(firebaseError('auth/network-request-failed'))
    await expect(updateSessionProfile('uid-1', { displayName: 'Ola' })).rejects.toThrow()
  })
})

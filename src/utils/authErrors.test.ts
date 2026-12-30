import { describe, expect, it } from 'vitest'
import {
  AUTH_ERROR_MESSAGES,
  AuthError,
  getAuthErrorMessage,
  PROFILE_UPDATE_ERROR_MESSAGE,
  toAuthError,
} from './authErrors'

const firebaseError = (code: string) => Object.assign(new Error(`Firebase: (${code}).`), { code })

describe('getAuthErrorMessage - registration', () => {
  it.each([
    ['auth/email-already-in-use', AUTH_ERROR_MESSAGES.emailInUse],
    ['auth/invalid-email', AUTH_ERROR_MESSAGES.invalidEmail],
    ['auth/weak-password', AUTH_ERROR_MESSAGES.weakPassword],
    // The password policy set in Firebase Console (Issue #84); the emulator never sends it.
    ['auth/password-does-not-meet-requirements', AUTH_ERROR_MESSAGES.weakPassword],
    ['auth/too-many-requests', AUTH_ERROR_MESSAGES.tooManyRequests],
    ['auth/network-request-failed', AUTH_ERROR_MESSAGES.network],
  ])('maps %s to its Polish message', (code, message) => {
    expect(getAuthErrorMessage(firebaseError(code), 'register')).toBe(message)
  })
})

describe('getAuthErrorMessage - login', () => {
  it.each([
    'auth/invalid-credential',
    'auth/user-not-found',
    'auth/wrong-password',
    'auth/invalid-email',
    'auth/user-disabled',
    'auth/email-already-in-use',
  ])('shows one generic message for %s (does not reveal whether the account exists)', (code) => {
    expect(getAuthErrorMessage(firebaseError(code), 'login')).toBe(
      AUTH_ERROR_MESSAGES.invalidCredentials,
    )
  })

  it('keeps the specific message for rate limiting and network errors', () => {
    expect(getAuthErrorMessage(firebaseError('auth/too-many-requests'), 'login')).toBe(
      AUTH_ERROR_MESSAGES.tooManyRequests,
    )
    expect(getAuthErrorMessage(firebaseError('auth/network-request-failed'), 'login')).toBe(
      AUTH_ERROR_MESSAGES.network,
    )
  })
})

describe('getAuthErrorMessage - fallbacks', () => {
  it('uses the default message for an unknown Firebase code', () => {
    expect(getAuthErrorMessage(firebaseError('auth/internal-error'), 'register')).toBe(
      AUTH_ERROR_MESSAGES.unknown,
    )
    expect(getAuthErrorMessage(firebaseError('auth/internal-error'), 'logout')).toBe(
      AUTH_ERROR_MESSAGES.unknown,
    )
  })

  it('does not call a failure of another service wrong credentials', () => {
    expect(getAuthErrorMessage(firebaseError('firestore/unavailable'), 'login')).toBe(AUTH_ERROR_MESSAGES.unknown)
  })

  it.each([new Error('boom'), 'boom', null, undefined, { code: 42 }])(
    'uses the default message for a non-Firebase error (%s)',
    (error) => {
      expect(getAuthErrorMessage(error, 'login')).toBe(AUTH_ERROR_MESSAGES.unknown)
    },
  )

  it('writes every message in Polish, without Firebase codes', () => {
    for (const message of [...Object.values(AUTH_ERROR_MESSAGES), PROFILE_UPDATE_ERROR_MESSAGE]) {
      expect(message).not.toMatch(/auth\/|Firebase/)
      expect(message.length).toBeGreaterThan(10)
    }
  })
})

describe('toAuthError', () => {
  it('wraps a Firebase error with the Polish message and keeps the code', () => {
    const error = toAuthError(firebaseError('auth/email-already-in-use'), 'register')

    expect(error).toBeInstanceOf(AuthError)
    expect(error.name).toBe('AuthError')
    expect(error.message).toBe(AUTH_ERROR_MESSAGES.emailInUse)
    expect(error.code).toBe('auth/email-already-in-use')
  })

  it('uses "unknown" as the code for a non-Firebase error', () => {
    expect(toAuthError(new Error('boom'), 'logout').code).toBe('unknown')
  })
})

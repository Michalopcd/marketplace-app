import type { AuthAction } from '../types/auth'

/**
 * Polish messages for Firebase Authentication errors (Issue #22).
 * Kept free of Firebase imports: errors are read by their `code` only.
 */
export const AUTH_ERROR_MESSAGES = {
  invalidCredentials: 'Nieprawidłowy e-mail lub hasło. Sprawdź dane i spróbuj ponownie.',
  emailInUse: 'Konto z tym adresem e-mail już istnieje. Zaloguj się albo użyj innego adresu.',
  invalidEmail: 'Podaj poprawny adres e-mail, np. imie@domena.pl.',
  weakPassword: 'Hasło nie spełnia zasad. Użyj co najmniej 8 znaków, wielkiej litery A–Z i znaku specjalnego, np. ! @ # lub ?.',
  tooManyRequests: 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.',
  network: 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie za chwilę.',
} as const

export const PROFILE_UPDATE_ERROR_MESSAGE =
  'Konto zostało utworzone, ale nie udało się zapisać imienia. Spróbuj ponownie później.'

/** Errors that are safe to name for any action: they say nothing about an account. */
const GENERAL_MESSAGES: Readonly<Record<string, string>> = {
  'auth/too-many-requests': AUTH_ERROR_MESSAGES.tooManyRequests,
  'auth/network-request-failed': AUTH_ERROR_MESSAGES.network,
}

const REGISTER_MESSAGES: Readonly<Record<string, string>> = {
  'auth/email-already-in-use': AUTH_ERROR_MESSAGES.emailInUse,
  'auth/invalid-email': AUTH_ERROR_MESSAGES.invalidEmail,
  'auth/weak-password': AUTH_ERROR_MESSAGES.weakPassword,
  // The password policy set in Firebase Console (Issue #84).
  'auth/password-does-not-meet-requirements': AUTH_ERROR_MESSAGES.weakPassword,
}

export class AuthError extends Error {
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'AuthError'
    this.code = code
  }
}

function getErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : null
  }
  return null
}

/**
 * The Polish message for a Firebase Auth error. Login never tells apart
 * "no such account" from "wrong password": every account-related code there
 * gives one generic message, so the form cannot be used to probe e-mails.
 */
export function getAuthErrorMessage(error: unknown, action: AuthAction): string {
  const code = getErrorCode(error)
  if (code === null) return AUTH_ERROR_MESSAGES.unknown

  const general = GENERAL_MESSAGES[code]
  if (general) return general

  if (action === 'login') {
    return code.startsWith('auth/') ? AUTH_ERROR_MESSAGES.invalidCredentials : AUTH_ERROR_MESSAGES.unknown
  }

  if (action === 'register') return REGISTER_MESSAGES[code] ?? AUTH_ERROR_MESSAGES.unknown

  return AUTH_ERROR_MESSAGES.unknown
}

export function toAuthError(error: unknown, action: AuthAction): AuthError {
  return new AuthError(getAuthErrorMessage(error, action), getErrorCode(error) ?? 'unknown')
}

/**
 * Polish messages for Firestore listing errors (Issue #37, pattern from storageErrors.ts).
 * Kept free of Firebase imports: errors are read by their `code` only.
 */
export const LISTING_ERROR_MESSAGES = {
  permissionDenied: 'Brak uprawnień do tej operacji.',
  notFound: 'Ogłoszenie nie zostało znalezione.',
  unavailable: 'Usługa jest chwilowo niedostępna. Spróbuj ponownie.',
  deadlineExceeded: 'Upłynął czas oczekiwania. Sprawdź połączenie i spróbuj ponownie.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie za chwilę.',
} as const

const CODE_TO_MESSAGE: Readonly<Record<string, string>> = {
  'permission-denied': LISTING_ERROR_MESSAGES.permissionDenied,
  'not-found': LISTING_ERROR_MESSAGES.notFound,
  unavailable: LISTING_ERROR_MESSAGES.unavailable,
  'deadline-exceeded': LISTING_ERROR_MESSAGES.deadlineExceeded,
}

export class ListingError extends Error {
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'ListingError'
    this.code = code
  }
}

function getErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : null
  }
  return null
}

export function isPermissionDenied(error: unknown): boolean {
  return getErrorCode(error) === 'permission-denied'
}

export function isNotFound(error: unknown): boolean {
  return getErrorCode(error) === 'not-found'
}

export function getListingErrorMessage(error: unknown): string {
  const code = getErrorCode(error)
  if (code === null) return LISTING_ERROR_MESSAGES.unknown
  return CODE_TO_MESSAGE[code] ?? LISTING_ERROR_MESSAGES.unknown
}

export function toListingError(error: unknown): ListingError {
  return new ListingError(
    getListingErrorMessage(error),
    getErrorCode(error) ?? 'unknown',
  )
}

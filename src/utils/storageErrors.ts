/**
 * Polish messages for Firebase Cloud Storage errors (Issue #36, pattern from authErrors.ts).
 * Kept free of Firebase imports: errors are read by their `code` only.
 */
export const STORAGE_ERROR_MESSAGES = {
  unauthorized: 'Brak uprawnień do tej operacji.',
  unauthenticated: 'Musisz być zalogowany, aby wykonać tę operację.',
  objectNotFound: 'Plik nie został znaleziony.',
  canceled: 'Przesyłanie zostało anulowane.',
  retryLimitExceeded: 'Przekroczono limit prób. Sprawdź połączenie i spróbuj ponownie.',
  quotaExceeded: 'Przekroczono limit przestrzeni. Skontaktuj się z administratorem.',
  invalidChecksum: 'Plik został uszkodzony podczas przesyłania. Spróbuj ponownie.',
  network: 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie za chwilę.',
} as const

const CODE_TO_MESSAGE: Readonly<Record<string, string>> = {
  'storage/unauthorized': STORAGE_ERROR_MESSAGES.unauthorized,
  'storage/unauthenticated': STORAGE_ERROR_MESSAGES.unauthenticated,
  'storage/object-not-found': STORAGE_ERROR_MESSAGES.objectNotFound,
  'storage/canceled': STORAGE_ERROR_MESSAGES.canceled,
  'storage/retry-limit-exceeded': STORAGE_ERROR_MESSAGES.retryLimitExceeded,
  'storage/quota-exceeded': STORAGE_ERROR_MESSAGES.quotaExceeded,
  'storage/invalid-checksum': STORAGE_ERROR_MESSAGES.invalidChecksum,
  'storage/server-file-wrong-size': STORAGE_ERROR_MESSAGES.invalidChecksum,
}

export class StorageError extends Error {
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'StorageError'
    this.code = code
  }
}

function getErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : null
  }
  return null
}

export function isObjectNotFound(error: unknown): boolean {
  return getErrorCode(error) === 'storage/object-not-found'
}

export function isCanceled(error: unknown): boolean {
  return getErrorCode(error) === 'storage/canceled'
}

export function getStorageErrorMessage(error: unknown): string {
  const code = getErrorCode(error)
  if (code === null) return STORAGE_ERROR_MESSAGES.unknown
  return CODE_TO_MESSAGE[code] ?? STORAGE_ERROR_MESSAGES.unknown
}

export function toStorageError(error: unknown): StorageError {
  return new StorageError(getStorageErrorMessage(error), getErrorCode(error) ?? 'unknown')
}

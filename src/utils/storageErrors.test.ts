import { describe, expect, it } from 'vitest'
import {
  getStorageErrorMessage,
  isCanceled,
  isObjectNotFound,
  STORAGE_ERROR_MESSAGES,
  StorageError,
  toStorageError,
} from './storageErrors'

describe('STORAGE_ERROR_MESSAGES', () => {
  it('has Polish messages for all known codes', () => {
    expect(STORAGE_ERROR_MESSAGES.unauthorized).toContain('uprawnień')
    expect(STORAGE_ERROR_MESSAGES.unauthenticated).toContain('zalogowany')
    expect(STORAGE_ERROR_MESSAGES.objectNotFound).toContain('znaleziony')
    expect(STORAGE_ERROR_MESSAGES.canceled).toContain('anulowane')
    expect(STORAGE_ERROR_MESSAGES.retryLimitExceeded).toContain('limit prób')
    expect(STORAGE_ERROR_MESSAGES.quotaExceeded).toContain('limit przestrzeni')
    expect(STORAGE_ERROR_MESSAGES.invalidChecksum).toContain('uszkodzony')
    expect(STORAGE_ERROR_MESSAGES.network).toContain('połączenia')
    expect(STORAGE_ERROR_MESSAGES.unknown).toContain('Spróbuj')
  })
})

describe('getStorageErrorMessage', () => {
  it('maps storage/unauthorized to Polish message', () => {
    expect(getStorageErrorMessage({ code: 'storage/unauthorized' })).toBe(STORAGE_ERROR_MESSAGES.unauthorized)
  })

  it('maps storage/unauthenticated', () => {
    expect(getStorageErrorMessage({ code: 'storage/unauthenticated' })).toBe(STORAGE_ERROR_MESSAGES.unauthenticated)
  })

  it('maps storage/object-not-found', () => {
    expect(getStorageErrorMessage({ code: 'storage/object-not-found' })).toBe(STORAGE_ERROR_MESSAGES.objectNotFound)
  })

  it('maps storage/canceled', () => {
    expect(getStorageErrorMessage({ code: 'storage/canceled' })).toBe(STORAGE_ERROR_MESSAGES.canceled)
  })

  it('maps storage/retry-limit-exceeded', () => {
    expect(getStorageErrorMessage({ code: 'storage/retry-limit-exceeded' })).toBe(STORAGE_ERROR_MESSAGES.retryLimitExceeded)
  })

  it('maps storage/quota-exceeded', () => {
    expect(getStorageErrorMessage({ code: 'storage/quota-exceeded' })).toBe(STORAGE_ERROR_MESSAGES.quotaExceeded)
  })

  it('maps storage/invalid-checksum', () => {
    expect(getStorageErrorMessage({ code: 'storage/invalid-checksum' })).toBe(STORAGE_ERROR_MESSAGES.invalidChecksum)
  })

  it('maps storage/server-file-wrong-size', () => {
    expect(getStorageErrorMessage({ code: 'storage/server-file-wrong-size' })).toBe(STORAGE_ERROR_MESSAGES.invalidChecksum)
  })

  it('returns unknown for unrecognised code', () => {
    expect(getStorageErrorMessage({ code: 'storage/some-new-code' })).toBe(STORAGE_ERROR_MESSAGES.unknown)
  })

  it('returns unknown for missing code', () => {
    expect(getStorageErrorMessage(new Error('oops'))).toBe(STORAGE_ERROR_MESSAGES.unknown)
  })

  it('returns unknown for a code that is not a string', () => {
    expect(getStorageErrorMessage({ code: 404 })).toBe(STORAGE_ERROR_MESSAGES.unknown)
  })

  it('returns unknown for null', () => {
    expect(getStorageErrorMessage(null)).toBe(STORAGE_ERROR_MESSAGES.unknown)
  })

  it('returns unknown for non-object', () => {
    expect(getStorageErrorMessage('string')).toBe(STORAGE_ERROR_MESSAGES.unknown)
  })
})

describe('isObjectNotFound', () => {
  it('returns true for storage/object-not-found', () => {
    expect(isObjectNotFound({ code: 'storage/object-not-found' })).toBe(true)
  })

  it('returns false for other codes', () => {
    expect(isObjectNotFound({ code: 'storage/unauthorized' })).toBe(false)
  })

  it('returns false for non-error', () => {
    expect(isObjectNotFound(null)).toBe(false)
  })
})

describe('isCanceled', () => {
  it('returns true for storage/canceled', () => {
    expect(isCanceled({ code: 'storage/canceled' })).toBe(true)
  })

  it('returns false for other codes', () => {
    expect(isCanceled({ code: 'storage/unauthorized' })).toBe(false)
  })
})

describe('StorageError', () => {
  it('creates error with message and code', () => {
    const err = new StorageError('msg', 'storage/canceled')
    expect(err.message).toBe('msg')
    expect(err.code).toBe('storage/canceled')
    expect(err.name).toBe('StorageError')
    expect(err).toBeInstanceOf(Error)
  })
})

describe('toStorageError', () => {
  it('wraps a Firebase error', () => {
    const err = toStorageError({ code: 'storage/unauthorized' })
    expect(err).toBeInstanceOf(StorageError)
    expect(err.message).toBe(STORAGE_ERROR_MESSAGES.unauthorized)
    expect(err.code).toBe('storage/unauthorized')
  })

  it('wraps unknown error', () => {
    const err = toStorageError(new Error('boom'))
    expect(err.code).toBe('unknown')
    expect(err.message).toBe(STORAGE_ERROR_MESSAGES.unknown)
  })
})

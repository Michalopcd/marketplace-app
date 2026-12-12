import { describe, expect, it } from 'vitest'
import {
  LISTING_ERROR_MESSAGES,
  ListingError,
  getListingErrorMessage,
  isNotFound,
  isPermissionDenied,
  toListingError,
} from './listingErrors'

describe('listingErrors', () => {
  describe('getListingErrorMessage', () => {
    it.each([
      ['permission-denied', LISTING_ERROR_MESSAGES.permissionDenied],
      ['not-found', LISTING_ERROR_MESSAGES.notFound],
      ['unavailable', LISTING_ERROR_MESSAGES.unavailable],
      ['deadline-exceeded', LISTING_ERROR_MESSAGES.deadlineExceeded],
    ])('maps %s to Polish message', (code, expected) => {
      expect(getListingErrorMessage({ code })).toBe(expected)
    })

    it('returns unknown message for unmapped code', () => {
      expect(getListingErrorMessage({ code: 'cancelled' })).toBe(
        LISTING_ERROR_MESSAGES.unknown,
      )
    })

    it('returns unknown message for non-object error', () => {
      expect(getListingErrorMessage('string error')).toBe(
        LISTING_ERROR_MESSAGES.unknown,
      )
    })

    it('returns unknown message for null', () => {
      expect(getListingErrorMessage(null)).toBe(
        LISTING_ERROR_MESSAGES.unknown,
      )
    })

    it('returns unknown message for error without code', () => {
      expect(getListingErrorMessage(new Error('oops'))).toBe(
        LISTING_ERROR_MESSAGES.unknown,
      )
    })

    it('returns unknown message for non-string code', () => {
      expect(getListingErrorMessage({ code: 42 })).toBe(
        LISTING_ERROR_MESSAGES.unknown,
      )
    })
  })

  describe('isPermissionDenied', () => {
    it('returns true for permission-denied code', () => {
      expect(isPermissionDenied({ code: 'permission-denied' })).toBe(true)
    })

    it('returns false for other codes', () => {
      expect(isPermissionDenied({ code: 'not-found' })).toBe(false)
    })

    it('returns false for non-object', () => {
      expect(isPermissionDenied('error')).toBe(false)
    })
  })

  describe('isNotFound', () => {
    it('returns true for not-found code', () => {
      expect(isNotFound({ code: 'not-found' })).toBe(true)
    })

    it('returns false for other codes', () => {
      expect(isNotFound({ code: 'permission-denied' })).toBe(false)
    })
  })

  describe('ListingError', () => {
    it('stores message and code', () => {
      const err = new ListingError('msg', 'not-found')
      expect(err.message).toBe('msg')
      expect(err.code).toBe('not-found')
      expect(err.name).toBe('ListingError')
    })

    it('extends Error', () => {
      expect(new ListingError('m', 'c')).toBeInstanceOf(Error)
    })
  })

  describe('toListingError', () => {
    it('converts Firebase error with known code', () => {
      const err = toListingError({ code: 'permission-denied' })
      expect(err).toBeInstanceOf(ListingError)
      expect(err.code).toBe('permission-denied')
      expect(err.message).toBe(LISTING_ERROR_MESSAGES.permissionDenied)
    })

    it('converts unknown error', () => {
      const err = toListingError(new Error('something'))
      expect(err.code).toBe('unknown')
      expect(err.message).toBe(LISTING_ERROR_MESSAGES.unknown)
    })
  })
})

import { describe, expect, it } from 'vitest'
import { accountNoticeOf, isListingDeletedState, LISTING_DELETED_STATE, profileSavedState } from './accountNotice'

describe('accountNotice', () => {
  it('reads every one-time notice from the router state', () => {
    expect(accountNoticeOf(LISTING_DELETED_STATE)).toBe('listingDeleted')
    expect(accountNoticeOf(profileSavedState(false))).toBe('profileSaved')
    expect(accountNoticeOf(profileSavedState(true))).toBe('profileSavedSessionFailed')
  })

  it.each([null, undefined, 'x', {}, { accountNotice: 'other' }])('ignores %j', (state) => {
    expect(accountNoticeOf(state)).toBeNull()
  })

  it('keeps the Issue #40 check for a deleted listing', () => {
    expect(isListingDeletedState(LISTING_DELETED_STATE)).toBe(true)
    expect(isListingDeletedState(profileSavedState(false))).toBe(false)
  })
})

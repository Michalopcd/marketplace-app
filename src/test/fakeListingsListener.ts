import { act } from '@testing-library/react'
import { vi } from 'vitest'
import * as listingsService from '../services/listingsService'
import type { Listing } from '../types/listing'
import { ListingError } from '../utils/listingErrors'

interface Subscription {
  next: listingsService.ListingsSnapshotHandler
  error: listingsService.ListingsErrorHandler
  unsubscribe: ReturnType<typeof vi.fn>
}

/**
 * Replaces `subscribeToListings` with a listener the test drives (Issue #54).
 * Pair with `<ListingsListener />` (./ListingsListener); restore with `vi.restoreAllMocks()`.
 */
export function fakeListingsListener() {
  const subscriptions: Subscription[] = []

  const spy = vi
    .spyOn(listingsService, 'subscribeToListings')
    .mockImplementation((next, error) => {
      const unsubscribe = vi.fn()
      subscriptions.push({ next, error, unsubscribe })
      return unsubscribe
    })

  const latest = () => {
    const subscription = subscriptions.at(-1)
    if (!subscription) throw new Error('No listings subscription yet.')
    return subscription
  }

  return {
    spy,
    subscriptions,
    /** Delivers a snapshot from the newest subscription. */
    emit(listings: readonly Listing[], fromCache = false) {
      act(() => latest().next({ listings: [...listings], fromCache }))
    },
    /** Ends the newest subscription with an error. */
    fail(message = 'Usługa jest chwilowo niedostępna. Spróbuj ponownie.', code = 'unavailable') {
      act(() => latest().error(new ListingError(message, code)))
    },
  }
}

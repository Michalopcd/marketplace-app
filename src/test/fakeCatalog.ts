import { act } from '@testing-library/react'
import { vi } from 'vitest'
import * as listingsService from '../services/listingsService'
import type { Listing, ListingFilters } from '../types/listing'
import { ListingError } from '../utils/listingErrors'
import { applyListingFilters } from '../utils/listingFilters'

interface Listener {
  deliver: () => void
  fail: (error: ListingError) => void
}

export function cursorAt(listing: Listing): listingsService.ListingsCursor {
  const time = Date.parse(listing.createdAt)
  return {
    id: listing.id,
    price: listing.price,
    createdAt: { seconds: Math.floor(time / 1000), nanoseconds: (time % 1000) * 1e6 },
  }
}

/**
 * Stands in for Firestore in tests of pages that show listings (Issue #84): the live first
 * page, the next pages, one listing and several by id, all from the same list. `null` means the server
 * has not answered yet. Restore with `vi.restoreAllMocks()`.
 */
export function fakeCatalog(initial: readonly Listing[] | null = null, initialFromCache = false) {
  let current = initial
  let fromCache = initialFromCache
  const listeners = new Set<Listener>()

  const matching = (filters: ListingFilters) =>
    applyListingFilters((current ?? []).filter(({ isSold }) => !isSold), filters)

  const listen = (listener: Listener) => {
    listeners.add(listener)
    if (current !== null) listener.deliver()
    return () => void listeners.delete(listener)
  }

  const first = vi
    .spyOn(listingsService, 'subscribeToFirstListings')
    .mockImplementation((filters, count, onNext, onError) =>
      listen({
        deliver: () => {
          const listings = matching(filters).slice(0, count)
          const last = listings.at(-1)
          onNext({ listings, readIds: listings.map(({ id }) => id), cursor: last && listings.length === count ? cursorAt(last) : null, fromCache })
        },
        fail: onError,
      }),
    )

  const page = vi
    .spyOn(listingsService, 'getListingsPage')
    .mockImplementation(async (filters, { pageSize, cursor }) => {
      const all = matching(filters)
      const start = cursor ? all.findIndex(({ id }) => id === cursor.id) + 1 : 0
      const listings = all.slice(start, start + pageSize)
      const last = listings.at(-1)
      return { listings, nextCursor: last && start + pageSize < all.length ? cursorAt(last) : null }
    })

  const one = vi
    .spyOn(listingsService, 'subscribeToListing')
    .mockImplementation((id, onNext, onError) =>
      listen({
        deliver: () => onNext({ listing: current?.find((listing) => listing.id === id) ?? null, fromCache }),
        fail: onError,
      }),
    )

  const byIds = vi
    .spyOn(listingsService, 'subscribeToListingsByIds')
    .mockImplementation((ids, onNext, onError) =>
      listen({
        deliver: () => onNext({ listings: (current ?? []).filter(({ id }) => ids.includes(id)), fromCache }),
        fail: onError,
      }),
    )

  return {
    first,
    page,
    one,
    byIds,
    listeners,
    /** The server's list changed: every open listener hears about it. */
    emit(listings: readonly Listing[], isFromCache = false) {
      current = listings
      fromCache = isFromCache
      act(() => [...listeners].forEach((listener) => listener.deliver()))
    },
    /** Ends every open listener with an error. */
    fail(message = 'Usługa jest chwilowo niedostępna. Spróbuj ponownie.', code = 'unavailable') {
      act(() => [...listeners].forEach((listener) => listener.fail(new ListingError(message, code))))
    },
  }
}

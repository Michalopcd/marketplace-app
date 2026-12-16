import { describe, expect, it } from 'vitest'
import { mockListings } from '../../data/mockListings'
import { setupStore } from '../store'
import type { Listing } from '../../types/listing'
import {
  FETCH_LISTINGS_ERROR,
  initialListingsState,
  listingRemoved,
  listingSoldChanged,
  listingUpserted,
  listingsReducer,
  listingsRetryRequested,
  listingsSnapshotReceived,
  listingsSubscriptionFailed,
  listingsSubscriptionStarted,
  listingsSubscriptionStopped,
  selectAvailableListings,
  selectCategorySummaries,
  selectFirestoreListing,
  selectNewestAvailableListings,
  selectListingById,
  selectListings,
  selectListingsIsFromCache,
  selectListingsRetryCount,
  type ListingsState,
} from './listingsSlice'

// Sample data stays a test fixture only (decision D3).
const sample = mockListings.slice(0, 3)

const listening: ListingsState = {
  ...initialListingsState,
  status: 'loading',
  subscriptionId: 'sub-1',
}

const stored: Listing = {
  id: 'fs-1',
  userId: 'u1',
  title: 'Firestore item',
  description: 'From Firestore',
  price: 50,
  category: 'electronics',
  condition: 'new',
  images: [],
  isSold: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

describe('listingsReducer – subscription lifecycle', () => {
  it('returns the initial state', () => {
    expect(listingsReducer(undefined, { type: 'unknown' })).toEqual(initialListingsState)
  })

  it('starts loading for the new listener and clears the error', () => {
    const previous = { ...initialListingsState, status: 'failed' as const, error: 'x' }
    const next = listingsReducer(previous, listingsSubscriptionStarted('sub-2'))

    expect(next.status).toBe('loading')
    expect(next.error).toBeNull()
    expect(next.subscriptionId).toBe('sub-2')
  })

  it('replaces the listings with each snapshot, without mutating the previous state', () => {
    const previous = { ...listening, items: [stored] }
    const before = structuredClone(previous)
    const next = listingsReducer(
      previous,
      listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [...sample], fromCache: false }),
    )

    expect(next.status).toBe('succeeded')
    // A listing deleted by someone else is gone with the next snapshot.
    expect(next.items).toEqual(sample)
    expect(next.isFromCache).toBe(false)
    expect(previous).toEqual(before)
  })

  it('accepts an empty snapshot as an empty catalogue', () => {
    const next = listingsReducer(
      listening,
      listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [], fromCache: false }),
    )

    expect(next.status).toBe('succeeded')
    expect(next.items).toEqual([])
  })

  it('records whether the snapshot came from the local cache', () => {
    const next = listingsReducer(
      listening,
      listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [...sample], fromCache: true }),
    )

    expect(selectListingsIsFromCache({ listings: next })).toBe(true)
  })

  it('ignores snapshots and errors from a replaced listener', () => {
    const replaced = listingsReducer(listening, listingsSubscriptionStarted('sub-2'))

    const afterSnapshot = listingsReducer(
      replaced,
      listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [...sample], fromCache: false }),
    )
    const afterError = listingsReducer(
      replaced,
      listingsSubscriptionFailed({ subscriptionId: 'sub-1', error: 'late' }),
    )

    expect(afterSnapshot).toEqual(replaced)
    expect(afterError).toEqual(replaced)
  })

  it('ignores deliveries after the listener stopped', () => {
    const stopped = listingsReducer(listening, listingsSubscriptionStopped('sub-1'))
    const next = listingsReducer(
      stopped,
      listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [...sample], fromCache: false }),
    )

    expect(stopped.subscriptionId).toBeNull()
    expect(next.items).toEqual([])
  })

  it('does not forget the current listener when an older one stops', () => {
    const current = listingsReducer(listening, listingsSubscriptionStarted('sub-2'))
    const next = listingsReducer(current, listingsSubscriptionStopped('sub-1'))

    expect(next.subscriptionId).toBe('sub-2')
  })

  it('drops the listings on a listener error instead of showing them as current', () => {
    const loaded = listingsReducer(
      listening,
      listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [...sample], fromCache: true }),
    )
    const next = listingsReducer(
      loaded,
      listingsSubscriptionFailed({ subscriptionId: 'sub-1', error: 'Usługa niedostępna.' }),
    )

    expect(next.status).toBe('failed')
    expect(next.error).toBe('Usługa niedostępna.')
    expect(next.items).toEqual([])
    expect(next.isFromCache).toBe(false)
  })

  it('falls back to the default message for an error without text', () => {
    const next = listingsReducer(
      listening,
      listingsSubscriptionFailed({ subscriptionId: 'sub-1', error: '' }),
    )

    expect(next.error).toBe(FETCH_LISTINGS_ERROR)
  })

  it('counts retry requests', () => {
    const next = listingsReducer(initialListingsState, listingsRetryRequested())

    expect(selectListingsRetryCount({ listings: next })).toBe(1)
  })
})

describe('listingsReducer – changes made on this device (Sprint 4 actions)', () => {
  it('listingUpserted adds a listing', () => {
    const state = listingsReducer(initialListingsState, listingUpserted(stored))

    expect(state.items).toEqual([stored])
  })

  it('listingUpserted replaces an existing listing in place', () => {
    const withListings = { ...initialListingsState, items: [sample[0], stored, sample[1]] }
    const state = listingsReducer(withListings, listingUpserted({ ...stored, title: 'Updated' }))

    expect(state.items.map((listing) => listing.id)).toEqual([sample[0].id, 'fs-1', sample[1].id])
    expect(state.items[1].title).toBe('Updated')
  })

  it('listingRemoved removes a listing', () => {
    const withListing = listingsReducer(initialListingsState, listingUpserted(stored))
    const state = listingsReducer(withListing, listingRemoved('fs-1'))

    expect(state.items).toEqual([])
  })

  it('listingRemoved is a no-op for a missing id', () => {
    const state = listingsReducer(initialListingsState, listingRemoved('missing'))

    expect(state).toEqual(initialListingsState)
  })

  it('listingSoldChanged changes only the status of the stored listing', () => {
    const edited = { ...stored, title: 'Zmieniony tytuł' }
    const withListing = listingsReducer(initialListingsState, listingUpserted(edited))
    const state = listingsReducer(
      withListing,
      listingSoldChanged({ id: 'fs-1', isSold: true, updatedAt: '2026-02-01T00:00:00Z' }),
    )

    expect(state.items[0]).toEqual({ ...edited, isSold: true, updatedAt: '2026-02-01T00:00:00Z' })
  })

  it('listingSoldChanged does not bring back a listing removed meanwhile', () => {
    const state = listingsReducer(
      initialListingsState,
      listingSoldChanged({ id: 'fs-1', isSold: true, updatedAt: '2026-02-01T00:00:00Z' }),
    )

    expect(state.items).toEqual([])
  })

  it('a later snapshot is the source of truth for a listing changed on this device', () => {
    const withLocal = listingsReducer(
      listening,
      listingUpserted({ ...stored, title: 'Lokalnie' }),
    )
    const state = listingsReducer(
      withLocal,
      listingsSnapshotReceived({
        subscriptionId: 'sub-1',
        listings: [{ ...stored, title: 'Z serwera' }],
        fromCache: false,
      }),
    )

    expect(state.items).toEqual([{ ...stored, title: 'Z serwera' }])
  })
})

describe('selectors', () => {
  const state = setupStore({
    listings: { ...initialListingsState, items: [...mockListings] },
  }).getState()

  it('selectListings returns the stored listings', () => {
    expect(selectListings(state)).toEqual(mockListings)
  })

  it('selectAvailableListings excludes sold items', () => {
    const available = selectAvailableListings(state)

    expect(available.length).toBeGreaterThan(0)
    expect(available.every((listing) => !listing.isSold)).toBe(true)
    expect(available).toHaveLength(mockListings.filter((listing) => !listing.isSold).length)
  })

  it('selectAvailableListings is memoized', () => {
    expect(selectAvailableListings(state)).toBe(selectAvailableListings(state))
  })

  it('selectListingById finds a listing or returns null', () => {
    const [first] = mockListings

    expect(selectListingById(state, first.id)).toEqual(first)
    expect(selectListingById(state, 'missing')).toBeNull()
  })

  it('selectFirestoreListing reads the same single source', () => {
    const [first] = mockListings

    expect(selectFirestoreListing(state, first.id)).toEqual(first)
    expect(selectFirestoreListing(state, 'missing')).toBeNull()
  })
})

describe('HOME selectors', () => {
  const state = setupStore({
    listings: { ...initialListingsState, items: [...mockListings] },
  }).getState()

  const available = mockListings.filter((listing) => !listing.isSold)

  it('selectNewestAvailableListings sorts available listings newest first', () => {
    const newest = selectNewestAvailableListings(state)

    expect(newest).toHaveLength(available.length)
    expect(newest.every((listing) => !listing.isSold)).toBe(true)
    for (let i = 1; i < newest.length; i++) {
      expect(newest[i - 1].createdAt >= newest[i].createdAt).toBe(true)
    }
  })

  it('selectNewestAvailableListings does not mutate the store items', () => {
    const before = state.listings.items.map((listing) => listing.id)
    selectNewestAvailableListings(state)

    expect(state.listings.items.map((listing) => listing.id)).toEqual(before)
  })

  it('selectCategorySummaries counts available listings per category entry', () => {
    const summaries = selectCategorySummaries(state)
    const byKey = Object.fromEntries(summaries.map((s) => [s.key, s]))

    expect(summaries.map((s) => s.label)).toEqual([
      'Kobiety',
      'Mężczyźni',
      'Dzieci',
      'Elektronika',
      'Dom',
      'Sport',
      'Inne',
    ])
    expect(byKey['fashion-women'].count).toBe(
      available.filter((l) => l.category === 'fashion' && l.subcategory === 'women').length,
    )
    expect(byKey.home.count).toBe(available.filter((l) => l.category === 'home').length)
    expect(summaries.reduce((sum, s) => sum + s.count, 0)).toBe(available.length)
  })

  it('gives every category its own representative cover, independent of listings', () => {
    const summaries = selectCategorySummaries(state)

    for (const summary of summaries) {
      expect(summary.image).toBe(`/images/categories/${summary.key}.webp`)
    }
    expect(new Set(summaries.map((s) => s.image)).size).toBe(summaries.length)
  })

  it('returns zero counts but keeps the covers without listings', () => {
    const empty = setupStore().getState()

    for (const summary of selectCategorySummaries(empty)) {
      expect(summary.count).toBe(0)
      expect(summary.image).toMatch(/^\/images\/categories\/.+\.webp$/)
    }
  })
})

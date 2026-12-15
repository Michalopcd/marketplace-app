import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../../data/mockListings'
import * as listingsService from '../../services/listingsService'
import { setupStore } from '../store'
import type { Listing } from '../../types/listing'
import {
  FETCH_LISTINGS_ERROR,
  fetchListings,
  initialListingsState,
  listingRemoved,
  listingSoldChanged,
  listingUpserted,
  listingsReducer,
  selectAvailableListings,
  selectCategorySummaries,
  selectFirestoreListing,
  selectNewestAvailableListings,
  selectListingById,
  selectListings,
  selectListingsError,
  selectListingsStatus,
} from './listingsSlice'

const sample = mockListings.slice(0, 3)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('listingsReducer', () => {
  it('returns the initial state', () => {
    expect(listingsReducer(undefined, { type: 'unknown' })).toEqual(
      initialListingsState,
    )
  })

  it('sets loading and clears the error on pending', () => {
    const previous = { ...initialListingsState, status: 'failed' as const, error: 'x' }
    const next = listingsReducer(previous, fetchListings.pending('req', undefined))

    expect(next.status).toBe('loading')
    expect(next.error).toBeNull()
  })

  it('stores items on fulfilled without mutating the previous state', () => {
    const previous = { ...initialListingsState, items: [sample[0]], status: 'loading' as const }
    const snapshot = structuredClone(previous)
    const next = listingsReducer(
      previous,
      fetchListings.fulfilled([...sample], 'req', undefined),
    )

    expect(next.status).toBe('succeeded')
    expect(next.items).toEqual(sample)
    expect(previous).toEqual(snapshot)
    expect(next).not.toBe(previous)
  })

  it('stores the rejection message on rejected', () => {
    const next = listingsReducer(
      initialListingsState,
      fetchListings.rejected(null, 'req', undefined, 'Custom error'),
    )

    expect(next.status).toBe('failed')
    expect(next.error).toBe('Custom error')
  })

  it('falls back to the default message when rejected without payload', () => {
    const next = listingsReducer(
      initialListingsState,
      fetchListings.rejected(new Error('boom'), 'req', undefined),
    )

    expect(next.error).toBe(FETCH_LISTINGS_ERROR)
  })
})

describe('fetchListings thunk', () => {
  it('loads listings from the service into the store', async () => {
    vi.spyOn(listingsService, 'getListings').mockResolvedValue([...sample])
    const store = setupStore()

    const pending = store.dispatch(fetchListings())
    expect(selectListingsStatus(store.getState())).toBe('loading')
    await pending

    expect(selectListingsStatus(store.getState())).toBe('succeeded')
    expect(selectListings(store.getState())).toEqual(sample)
  })

  it('skips a second request while one is in flight', async () => {
    const spy = vi
      .spyOn(listingsService, 'getListings')
      .mockResolvedValue([...sample])
    const store = setupStore()

    await Promise.all([
      store.dispatch(fetchListings()),
      store.dispatch(fetchListings()),
    ])

    expect(spy).toHaveBeenCalledTimes(1)
    expect(selectListings(store.getState())).toEqual(sample)
  })

  it('sets a user-facing error when the service fails', async () => {
    vi.spyOn(listingsService, 'getListings').mockRejectedValue(
      new Error('network down'),
    )
    const store = setupStore()

    await store.dispatch(fetchListings())

    expect(selectListingsStatus(store.getState())).toBe('failed')
    expect(selectListingsError(store.getState())).toBe(FETCH_LISTINGS_ERROR)
    expect(selectListings(store.getState())).toEqual([])
  })
})

describe('selectors', () => {
  const store = setupStore({
    listings: { ...initialListingsState, items: [...mockListings] },
  })
  const state = store.getState()

  it('selectAvailableListings excludes sold items', () => {
    const available = selectAvailableListings(state)

    expect(available.length).toBeGreaterThan(0)
    expect(available.every((listing) => !listing.isSold)).toBe(true)
    expect(available).toHaveLength(
      mockListings.filter((listing) => !listing.isSold).length,
    )
  })

  it('selectAvailableListings is memoized', () => {
    expect(selectAvailableListings(state)).toBe(selectAvailableListings(state))
  })

  it('selectListingById finds a listing or returns null', () => {
    const [first] = mockListings

    expect(selectListingById(state, first.id)).toEqual(first)
    expect(selectListingById(state, 'missing')).toBeNull()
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
      available.filter((l) => l.category === 'fashion' && l.subcategory === 'women')
        .length,
    )
    expect(byKey.home.count).toBe(
      available.filter((l) => l.category === 'home').length,
    )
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

describe('firestoreListings reducers', () => {
  const firestoreListing: Listing = {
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

  it('listingUpserted adds a listing to firestoreListings', () => {
    const state = listingsReducer(initialListingsState, listingUpserted(firestoreListing))
    expect(state.firestoreListings['fs-1']).toEqual(firestoreListing)
  })

  it('listingUpserted updates an existing listing', () => {
    const withListing = listingsReducer(initialListingsState, listingUpserted(firestoreListing))
    const updated = { ...firestoreListing, title: 'Updated' }
    const state = listingsReducer(withListing, listingUpserted(updated))
    expect(state.firestoreListings['fs-1'].title).toBe('Updated')
  })

  it('listingRemoved removes a listing from firestoreListings', () => {
    const withListing = listingsReducer(initialListingsState, listingUpserted(firestoreListing))
    const state = listingsReducer(withListing, listingRemoved('fs-1'))
    expect(state.firestoreListings['fs-1']).toBeUndefined()
  })

  it('listingSoldChanged changes only the status of the stored listing', () => {
    const edited = { ...firestoreListing, title: 'Zmieniony tytuł' }
    const withListing = listingsReducer(initialListingsState, listingUpserted(edited))
    const state = listingsReducer(
      withListing,
      listingSoldChanged({ id: 'fs-1', isSold: true, updatedAt: '2026-02-01T00:00:00Z' }),
    )
    expect(state.firestoreListings['fs-1']).toEqual({
      ...edited,
      isSold: true,
      updatedAt: '2026-02-01T00:00:00Z',
    })
  })

  it('listingSoldChanged does not bring back a listing removed meanwhile', () => {
    const state = listingsReducer(
      initialListingsState,
      listingSoldChanged({ id: 'fs-1', isSold: true, updatedAt: '2026-02-01T00:00:00Z' }),
    )
    expect(state.firestoreListings['fs-1']).toBeUndefined()
  })

  it('listingRemoved is a no-op for missing id', () => {
    const state = listingsReducer(initialListingsState, listingRemoved('missing'))
    expect(state).toEqual(initialListingsState)
  })

  it('does not affect mock items', () => {
    const withItems = { ...initialListingsState, items: [...mockListings] }
    const state = listingsReducer(withItems, listingUpserted(firestoreListing))
    expect(state.items).toEqual(mockListings)
  })
})

describe('selectListingById with firestoreListings', () => {
  const firestoreListing: Listing = {
    id: 'fs-2',
    userId: 'u2',
    title: 'FS Listing',
    description: 'From Firestore',
    price: 20,
    category: 'home',
    condition: 'good',
    images: [],
    isSold: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }

  it('finds a listing in firestoreListings when not in items', () => {
    const store = setupStore({
      listings: {
        ...initialListingsState,
        items: [...mockListings],
        firestoreListings: { 'fs-2': firestoreListing },
      },
    })
    expect(selectListingById(store.getState(), 'fs-2')).toEqual(firestoreListing)
  })

  it('prefers mock items over firestoreListings for same id', () => {
    const mockFirst = mockListings[0]
    const store = setupStore({
      listings: {
        ...initialListingsState,
        items: [...mockListings],
        firestoreListings: { [mockFirst.id]: firestoreListing },
      },
    })
    expect(selectListingById(store.getState(), mockFirst.id)!.title).toBe(mockFirst.title)
  })

  it('returns null when not found in either', () => {
    const store = setupStore({
      listings: { ...initialListingsState, items: [...mockListings] },
    })
    expect(selectListingById(store.getState(), 'nonexistent')).toBeNull()
  })
})

describe('selectFirestoreListing', () => {
  const firestoreListing: Listing = {
    id: 'fs-3',
    userId: 'u3',
    title: 'FS Only',
    description: 'Firestore only',
    price: 10,
    category: 'other',
    condition: 'fair',
    images: [],
    isSold: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }

  it('returns a firestore listing by id', () => {
    const store = setupStore({
      listings: {
        ...initialListingsState,
        firestoreListings: { 'fs-3': firestoreListing },
      },
    })
    expect(selectFirestoreListing(store.getState(), 'fs-3')).toEqual(firestoreListing)
  })

  it('returns null for missing id', () => {
    const store = setupStore()
    expect(selectFirestoreListing(store.getState(), 'missing')).toBeNull()
  })
})

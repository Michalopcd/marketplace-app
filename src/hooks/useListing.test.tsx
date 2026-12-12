// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { initialListingsState } from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import type { Listing } from '../types/listing'
import * as listingsService from '../services/listingsService'
import * as firebaseModule from '../services/firebase'
import { useListing } from './useListing'

const loadedStore = () =>
  setupStore({
    listings: { ...initialListingsState, status: 'succeeded', items: [...mockListings] },
  })

function renderListing(store: AppStore, id: string | undefined) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return renderHook(() => useListing(id), { wrapper })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useListing', () => {
  it('returns the listing when it is loaded', () => {
    const { result } = renderListing(loadedStore(), 'listing-1')

    expect(result.current.listing?.title).toBe('Wełniany płaszcz oversize')
    expect(result.current).toMatchObject({ isLoading: false, error: null, isNotFound: false })
  })

  it('also returns sold listings (they stay reachable by link)', () => {
    const { result } = renderListing(loadedStore(), 'listing-8')

    expect(result.current.listing?.isSold).toBe(true)
  })

  it('reports an unknown id as not found', async () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(null)

    const { result } = renderListing(loadedStore(), 'listing-404')

    await waitFor(() => expect(result.current.isNotFound).toBe(true))
    expect(result.current.listing).toBeNull()
  })

  it('treats a missing id as not found', () => {
    const { result } = renderListing(loadedStore(), undefined)

    expect(result.current.isNotFound).toBe(true)
  })

  it('loads the listings on a direct visit, without "not found" in between', async () => {
    vi.spyOn(listingsService, 'getListings').mockResolvedValue([...mockListings])
    const { result } = renderListing(setupStore(), 'listing-5')

    expect(result.current).toMatchObject({ isLoading: true, isNotFound: false, listing: null })

    await waitFor(() => expect(result.current.listing?.id).toBe('listing-5'))
    expect(result.current.isNotFound).toBe(false)
  })

  it('exposes the error and retries', async () => {
    const spy = vi
      .spyOn(listingsService, 'getListings')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([...mockListings])
    const { result } = renderListing(setupStore(), 'listing-1')

    await waitFor(() => expect(result.current.error).toBe('Nie udało się pobrać ogłoszeń.'))
    expect(result.current.isNotFound).toBe(false)

    act(() => result.current.retry())

    await waitFor(() => expect(result.current.listing?.id).toBe('listing-1'))
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('useListing with Firestore fallback', () => {
  const firestoreListing: Listing = {
    id: 'firestore-1',
    userId: 'u1',
    title: 'From Firestore',
    description: 'A Firestore listing',
    price: 50,
    category: 'electronics',
    condition: 'new',
    images: [],
    isSold: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }

  it('fetches from Firestore when id not in mock items', async () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(firestoreListing)

    const { result } = renderListing(loadedStore(), 'firestore-1')

    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))
    expect(result.current.isNotFound).toBe(false)
  })

  it('returns isNotFound when Firestore also has no listing', async () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(null)

    const { result } = renderListing(loadedStore(), 'nonexistent')

    await waitFor(() => expect(result.current.isNotFound).toBe(true))
    expect(result.current.listing).toBeNull()
  })

  it('exposes firestoreError on Firestore failure', async () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
    vi.spyOn(listingsService, 'getListing').mockRejectedValue(new Error('Brak uprawnień'))

    const { result } = renderListing(loadedStore(), 'firestore-err')

    await waitFor(() => expect(result.current.firestoreError).toBe('Brak uprawnień'))
  })

  it('skips Firestore fetch when Firestore is not available', async () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(false)
    const spy = vi.spyOn(listingsService, 'getListing')

    const { result } = renderListing(loadedStore(), 'unknown-id')

    await waitFor(() => expect(result.current.isNotFound).toBe(true))
    expect(spy).not.toHaveBeenCalled()
  })

  it('does not fetch from Firestore for mock listing ids', () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
    const spy = vi.spyOn(listingsService, 'getListing')

    renderListing(loadedStore(), 'listing-1')

    expect(spy).not.toHaveBeenCalled()
  })

 it('returns listing from firestoreListings cache without fetching', () => {
  vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
  const spy = vi.spyOn(listingsService, 'getListing')

  const store = setupStore({
    listings: {
      ...initialListingsState,
      status: 'succeeded',
      items: [...mockListings],
      firestoreListings: { 'firestore-1': firestoreListing },
    },
  })

  const { result } = renderListing(store, 'firestore-1')

  expect(result.current.listing?.id).toBe('firestore-1')
  expect(spy).not.toHaveBeenCalled()
})
})

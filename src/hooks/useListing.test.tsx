// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import {
  FETCH_LISTINGS_ERROR,
  initialListingsState,
  listingsSnapshotReceived,
  listingsSubscriptionStarted,
  selectListingsRetryCount,
  type ListingsState,
} from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import type { Listing } from '../types/listing'
import * as listingsService from '../services/listingsService'
import { useListing } from './useListing'

// Sample listings are test fixtures only (D3); in the app every listing comes from Firestore.
const storeWith = (listings: Partial<ListingsState>) =>
  setupStore({ listings: { ...initialListingsState, ...listings } })

const fromServer = () => storeWith({ status: 'succeeded', items: [...mockListings] })
const fromCache = () =>
  storeWith({ status: 'succeeded', items: [...mockListings], isFromCache: true })

function renderListing(store: AppStore, id: string | undefined) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return renderHook(() => useListing(id), { wrapper })
}

const extra: Listing = {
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

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useListing – from the listings listener', () => {
  it('returns the listing without reading it again', () => {
    const spy = vi.spyOn(listingsService, 'getListing')
    const { result } = renderListing(fromServer(), 'listing-1')

    expect(result.current.listing?.title).toBe('Wełniany płaszcz oversize')
    expect(result.current).toMatchObject({ isLoading: false, error: null, isNotFound: false })
    expect(spy).not.toHaveBeenCalled()
  })

  it('also returns sold listings (they stay reachable by link)', () => {
    const { result } = renderListing(fromServer(), 'listing-8')

    expect(result.current.listing?.isSold).toBe(true)
  })

  it('reports an id missing from a server snapshot as not found, without another read', () => {
    const spy = vi.spyOn(listingsService, 'getListing')
    const { result } = renderListing(fromServer(), 'listing-404')

    expect(result.current.isNotFound).toBe(true)
    expect(result.current.listing).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('treats a missing id as not found', () => {
    const { result } = renderListing(fromServer(), undefined)

    expect(result.current.isNotFound).toBe(true)
  })

  it('waits for the first snapshot on a direct visit, without "not found" in between', () => {
    const spy = vi.spyOn(listingsService, 'getListing')
    const store = setupStore()
    const { result } = renderListing(store, 'listing-5')

    expect(result.current).toMatchObject({ isLoading: true, isNotFound: false, listing: null })

    act(() => {
      store.dispatch(listingsSubscriptionStarted('sub-1'))
      store.dispatch(
        listingsSnapshotReceived({
          subscriptionId: 'sub-1',
          listings: [...mockListings],
          fromCache: false,
        }),
      )
    })

    expect(result.current.listing?.id).toBe('listing-5')
    expect(result.current.isNotFound).toBe(false)
    expect(spy).not.toHaveBeenCalled()
  })

  it('shows a listing that appears in a later snapshot', () => {
    const store = storeWith({ status: 'loading', subscriptionId: 'sub-1' })
    const { result } = renderListing(store, 'firestore-1')

    act(() => {
      store.dispatch(
        listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [extra], fromCache: false }),
      )
    })

    expect(result.current.listing).toEqual(extra)
  })

  it('reports a listing deleted elsewhere as not found', () => {
    const store = storeWith({ status: 'succeeded', items: [extra], subscriptionId: 'sub-1' })
    const { result } = renderListing(store, 'firestore-1')

    act(() => {
      store.dispatch(
        listingsSnapshotReceived({ subscriptionId: 'sub-1', listings: [], fromCache: false }),
      )
    })

    expect(result.current.isNotFound).toBe(true)
  })

  it('reports a listener error as an error, not as not found, and retries', () => {
    const store = storeWith({ status: 'failed', error: FETCH_LISTINGS_ERROR })
    const { result } = renderListing(store, 'listing-1')

    expect(result.current.error).toBe(FETCH_LISTINGS_ERROR)
    expect(result.current.isNotFound).toBe(false)

    act(() => result.current.retry())

    expect(selectListingsRetryCount(store.getState())).toBe(1)
  })
})

describe('useListing – direct read when only the cache answered', () => {
  it('reads the document when the cached snapshot does not have it', async () => {
    const spy = vi.spyOn(listingsService, 'getListing').mockResolvedValue(extra)
    const { result } = renderListing(fromCache(), 'firestore-1')

    expect(result.current).toMatchObject({ isLoading: true, isNotFound: false })

    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))
    expect(result.current.isNotFound).toBe(false)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('reports not found once the server confirms it', async () => {
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(null)
    const { result } = renderListing(fromCache(), 'nonexistent')

    await waitFor(() => expect(result.current.isNotFound).toBe(true))
    expect(result.current.listing).toBeNull()
  })

  it('keeps a failed read apart from a missing listing', async () => {
    vi.spyOn(listingsService, 'getListing').mockRejectedValue(
      new Error('Usługa jest chwilowo niedostępna. Spróbuj ponownie.'),
    )
    const { result } = renderListing(fromCache(), 'firestore-err')

    await waitFor(() =>
      expect(result.current.firestoreError).toBe(
        'Usługa jest chwilowo niedostępna. Spróbuj ponownie.',
      ),
    )
    expect(result.current.isNotFound).toBe(false)
  })

  it('reads again on retry after a failed read', async () => {
    const spy = vi
      .spyOn(listingsService, 'getListing')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(extra)
    const { result } = renderListing(fromCache(), 'firestore-1')

    await waitFor(() => expect(result.current.firestoreError).toBe('offline'))
    act(() => result.current.retry())

    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('does not read listings the cache already has', () => {
    const spy = vi.spyOn(listingsService, 'getListing')

    renderListing(fromCache(), 'listing-1')

    expect(spy).not.toHaveBeenCalled()
  })
})

describe('useListing – a direct read and later snapshots (code review #54)', () => {
  const cachedStore = () =>
    storeWith({
      status: 'succeeded',
      items: [...mockListings],
      isFromCache: true,
      subscriptionId: 'sub-1',
    })

  function snapshot(store: AppStore, listings: Listing[], fromCache: boolean) {
    act(() => {
      store.dispatch(listingsSnapshotReceived({ subscriptionId: 'sub-1', listings, fromCache }))
    })
  }

  function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((done) => {
      resolve = done
    })
    return { promise, resolve }
  }

  it('keeps the listing it read apart from the listener list', async () => {
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(extra)
    const store = cachedStore()
    const { result } = renderListing(store, 'firestore-1')

    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))
    expect(store.getState().listings.items.some((item) => item.id === 'firestore-1')).toBe(false)
  })

  it('keeps showing the listing it read when a cached snapshot without it arrives', async () => {
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(extra)
    const store = cachedStore()
    const { result } = renderListing(store, 'firestore-1')
    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))

    snapshot(store, [...mockListings], true)

    expect(result.current.listing?.id).toBe('firestore-1')
    expect(result.current.isNotFound).toBe(false)
  })

  it('shows the newer copy from a later server snapshot', async () => {
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(extra)
    const store = cachedStore()
    const { result } = renderListing(store, 'firestore-1')
    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))

    snapshot(store, [{ ...extra, title: 'Renamed' }], false)

    expect(result.current.listing?.title).toBe('Renamed')
  })

  it('reports not found once a server snapshot no longer has the listing it read', async () => {
    vi.spyOn(listingsService, 'getListing').mockResolvedValue(extra)
    const store = cachedStore()
    const { result } = renderListing(store, 'firestore-1')
    await waitFor(() => expect(result.current.listing?.id).toBe('firestore-1'))

    snapshot(store, [...mockListings], false)

    expect(result.current.listing).toBeNull()
    expect(result.current.isNotFound).toBe(true)
  })

  it('keeps a network error, not "not found", through a cached snapshot', async () => {
    vi.spyOn(listingsService, 'getListing').mockRejectedValue(new Error('offline'))
    const store = cachedStore()
    const { result } = renderListing(store, 'firestore-1')
    await waitFor(() => expect(result.current.firestoreError).toBe('offline'))

    snapshot(store, [...mockListings], true)

    expect(result.current.firestoreError).toBe('offline')
    expect(result.current.isNotFound).toBe(false)
  })

  it('ignores a late answer for the previous id', async () => {
    const first = deferred<Listing | null>()
    vi.spyOn(listingsService, 'getListing').mockImplementation((id) =>
      id === 'firestore-1' ? first.promise : Promise.resolve({ ...extra, id: 'firestore-2', title: 'Second' }),
    )
    const store = cachedStore()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    )
    const { result, rerender } = renderHook(({ id }) => useListing(id), {
      wrapper,
      initialProps: { id: 'firestore-1' },
    })

    rerender({ id: 'firestore-2' })
    await waitFor(() => expect(result.current.listing?.title).toBe('Second'))

    await act(async () => {
      first.resolve(extra)
      await first.promise
    })

    expect(result.current.listing?.title).toBe('Second')
  })

  it('does nothing with an answer that arrives after unmounting', async () => {
    const pending = deferred<Listing | null>()
    vi.spyOn(listingsService, 'getListing').mockReturnValue(pending.promise)
    const errors = vi.spyOn(console, 'error')
    const store = cachedStore()
    const { unmount } = renderListing(store, 'firestore-1')

    unmount()
    await act(async () => {
      pending.resolve(extra)
      await pending.promise
    })

    expect(errors).not.toHaveBeenCalled()
    expect(store.getState().listings.items.some((item) => item.id === 'firestore-1')).toBe(false)
  })
})

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import {
  initialListingsState,
  listingsListenerNeeded,
  listingsRetryRequested,
} from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import {
  subscribeToListings,
  type ListingsErrorHandler,
  type ListingsSnapshotHandler,
} from '../services/listingsService'
import { ListingError } from '../utils/listingErrors'
import { useListingsSubscription } from './useListingsSubscription'

vi.mock('../services/listingsService', () => ({
  subscribeToListings: vi.fn(),
}))

interface FakeListener {
  next: ListingsSnapshotHandler
  error: ListingsErrorHandler
  unsubscribe: ReturnType<typeof vi.fn>
}

const subscribe = vi.mocked(subscribeToListings)
let listeners: FakeListener[] = []

beforeEach(() => {
  listeners = []
  subscribe.mockReset()
  subscribe.mockImplementation((next, error) => {
    const unsubscribe = vi.fn()
    listeners.push({ next, error, unsubscribe })
    return unsubscribe
  })
})

function renderSubscription(store: AppStore, strict = false) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return renderHook(() => useListingsSubscription(), { wrapper, reactStrictMode: strict })
}

const sample = mockListings.slice(0, 2)

/** A store where a page has already asked for listings. */
const neededStore = () =>
  setupStore({ listings: { ...initialListingsState, isListenerNeeded: true } })

describe('useListingsSubscription', () => {
  it('opens no Firestore connection until a page shows listings', () => {
    const store = setupStore()
    renderSubscription(store)

    expect(subscribe).not.toHaveBeenCalled()
    expect(store.getState().listings.status).toBe('idle')

    act(() => {
      store.dispatch(listingsListenerNeeded())
    })

    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(store.getState().listings.status).toBe('loading')
  })

  it('subscribes once and loads the first snapshot into the store', () => {
    const store = neededStore()
    renderSubscription(store)

    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(store.getState().listings.status).toBe('loading')

    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))

    expect(store.getState().listings).toMatchObject({ status: 'succeeded', items: sample })
  })

  it('applies every later snapshot (real-time create, update, delete)', () => {
    const store = neededStore()
    renderSubscription(store)

    act(() => listeners[0].next({ listings: [sample[0]], fromCache: false }))
    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))
    expect(store.getState().listings.items).toEqual(sample)

    const renamed = { ...sample[1], title: 'Nowy tytuł' }
    act(() => listeners[0].next({ listings: [renamed], fromCache: false }))
    expect(store.getState().listings.items).toEqual([renamed])
  })

  it('stops the listener on unmount and ignores whatever it still delivers', () => {
    const store = neededStore()
    const { unmount } = renderSubscription(store)

    unmount()
    expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)

    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))
    expect(store.getState().listings.items).toEqual([])
  })

  it('keeps one live listener under StrictMode and ignores the discarded one', () => {
    const store = neededStore()
    renderSubscription(store, true)

    // StrictMode mounts, unmounts and mounts again: two subscriptions, the first one stopped.
    expect(listeners).toHaveLength(2)
    expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)
    expect(listeners[1].unsubscribe).not.toHaveBeenCalled()

    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))
    expect(store.getState().listings.status).toBe('loading')

    act(() => listeners[1].next({ listings: [sample[0]], fromCache: false }))
    expect(store.getState().listings.items).toEqual([sample[0]])
  })

  it('reports a listener error and drops the listings it had', () => {
    const store = neededStore()
    renderSubscription(store)

    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))
    act(() =>
      listeners[0].error(
        new ListingError('Usługa jest chwilowo niedostępna. Spróbuj ponownie.', 'unavailable'),
      ),
    )

    expect(store.getState().listings).toMatchObject({
      status: 'failed',
      error: 'Usługa jest chwilowo niedostępna. Spróbuj ponownie.',
      items: [],
    })
  })

  it('subscribes again on retry and ignores the old listener', () => {
    const store = neededStore()
    renderSubscription(store)

    act(() => listeners[0].error(new ListingError('Błąd', 'unavailable')))
    act(() => {
      store.dispatch(listingsRetryRequested())
    })

    expect(listeners).toHaveLength(2)
    expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)
    expect(store.getState().listings.status).toBe('loading')

    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))
    expect(store.getState().listings.status).toBe('loading')

    act(() => listeners[1].next({ listings: [...sample], fromCache: false }))
    expect(store.getState().listings).toMatchObject({ status: 'succeeded', items: sample })
  })

  it('records cache-only snapshots and the return to server data', () => {
    const store = neededStore()
    renderSubscription(store)

    act(() => listeners[0].next({ listings: [...sample], fromCache: true }))
    expect(store.getState().listings.isFromCache).toBe(true)

    act(() => listeners[0].next({ listings: [...sample], fromCache: false }))
    expect(store.getState().listings.isFromCache).toBe(false)
  })
})

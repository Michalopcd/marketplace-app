// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { mockListings } from '../data/mockListings'
import {
  FETCH_LISTINGS_ERROR,
  initialListingsState,
  listingsSnapshotReceived,
  LISTINGS_OFFLINE_ERROR,
  selectListingsRetryCount,
} from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import type { Listing } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { useLoadMore } from './useLoadMore'
import { useMarketplaceListings } from './useMarketplaceListings'

const loadedStore = () =>
  setupStore({
    listings: { ...initialListingsState, status: 'succeeded', items: [...mockListings] },
  })

function renderMarketplace(store: AppStore, route = '/marketplace') {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </Provider>
  )
  return renderHook(() => ({ ...useMarketplaceListings(), location: useLocation() }), {
    wrapper,
  })
}

const available = mockListings.filter((listing) => !listing.isSold)

describe('useMarketplaceListings', () => {
  it('is loading until the listener delivers the first snapshot', () => {
    const { result } = renderMarketplace(setupStore())

    expect(result.current.isLoading).toBe(true)
    expect(result.current.listings).toEqual([])
  })

  it('returns the available listings newest first', () => {
    const { result } = renderMarketplace(loadedStore())

    expect(result.current.isLoading).toBe(false)
    expect(result.current.listings.map((l) => l.id)).toEqual(
      available.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).map((l) => l.id),
    )
  })

  it('never returns sold listings', () => {
    const { result } = renderMarketplace(loadedStore())

    expect(mockListings.some((l) => l.isSold)).toBe(true)
    expect(result.current.listings.every((l) => !l.isSold)).toBe(true)
    expect(result.current.totalAvailable).toBe(available.length)
    expect(result.current.hasActiveCriteria).toBe(false)
  })

  it('applies the filters and sorting from the URL', () => {
    const { result } = renderMarketplace(
      loadedStore(),
      '/marketplace?category=fashion&subcategory=women&sortBy=price-asc',
    )

    const prices = result.current.listings.map((l) => l.price)
    expect(result.current.listings.length).toBeGreaterThan(0)
    expect(
      result.current.listings.every((l) => l.category === 'fashion' && l.subcategory === 'women'),
    ).toBe(true)
    expect(prices).toEqual(prices.toSorted((a, b) => a - b))
    expect(result.current.activeFilterCount).toBe(1)
    expect(result.current.hasActiveCriteria).toBe(true)
  })

  it('reports no results for criteria that match nothing', () => {
    const { result } = renderMarketplace(loadedStore(), '/marketplace?query=nieistniejacy-produkt')

    expect(result.current.listings).toEqual([])
    expect(result.current.totalAvailable).toBe(available.length)
    expect(result.current.activeFilterCount).toBe(0)
    expect(result.current.hasActiveCriteria).toBe(true)
  })

  it('distinguishes an empty catalogue from an empty result', () => {
    const store = setupStore({
      listings: { ...initialListingsState, status: 'succeeded', items: [] },
    })
    const { result } = renderMarketplace(store)

    expect(result.current.listings).toEqual([])
    expect(result.current.totalAvailable).toBe(0)
    expect(result.current.hasActiveCriteria).toBe(false)
  })

  it('ignores invalid URL parameters', () => {
    const { result } = renderMarketplace(loadedStore(), '/marketplace?category=cars&maxPrice=abc')

    expect(result.current.listings).toHaveLength(available.length)
    expect(result.current.hasActiveCriteria).toBe(false)
  })

  it('updates the results when the filters change', () => {
    const { result } = renderMarketplace(loadedStore())

    act(() => result.current.setFilters({ category: 'electronics' }))

    expect(result.current.location.search).toBe('?category=electronics')
    expect(result.current.listings.length).toBeGreaterThan(0)
    expect(result.current.listings.every((l) => l.category === 'electronics')).toBe(true)
  })

  it('exposes the listener error and asks for a new subscription on retry', () => {
    const store = setupStore({
      listings: { ...initialListingsState, status: 'failed', error: FETCH_LISTINGS_ERROR },
    })
    const { result } = renderMarketplace(store)

    expect(result.current.error).toBe(FETCH_LISTINGS_ERROR)
    expect(result.current.listings).toEqual([])

    act(() => result.current.retry())

    expect(selectListingsRetryCount(store.getState())).toBe(1)
  })

  it('flags cached listings as possibly out of date', () => {
    const store = setupStore({
      listings: {
        ...initialListingsState,
        status: 'succeeded',
        items: [...mockListings],
        isFromCache: true,
      },
    })
    const { result } = renderMarketplace(store)

    expect(result.current).toMatchObject({ isStale: true, error: null })
    expect(result.current.listings).toHaveLength(available.length)
  })

  it('reports an empty cache as a connection error, not as an empty catalogue', () => {
    const store = setupStore({
      listings: { ...initialListingsState, status: 'succeeded', items: [], isFromCache: true },
    })
    const { result } = renderMarketplace(store)

    expect(result.current.error).toBe(LISTINGS_OFFLINE_ERROR)
    expect(result.current.isStale).toBe(false)
  })
})

// ── Issue #55: results while the listener keeps delivering ─────

const SUBSCRIPTION = 'sub-55'

/** A listing as the Firestore listener maps it (ISO dates, no sample data). */
function liveListing(n: number, overrides: Partial<Listing> = {}): Listing {
  const day = String(1 + (n % 28)).padStart(2, '0')
  const minute = String(n % 60).padStart(2, '0')
  return {
    id: `live-${String(n).padStart(3, '0')}`,
    userId: 'owner-1',
    title: `Rower ${n}`,
    description: 'Ogłoszenie z Firestore.',
    price: 100 + n,
    category: 'sports',
    condition: 'good',
    images: [],
    isSold: false,
    createdAt: `2026-11-${day}T10:${minute}:00.000Z`,
    updatedAt: `2026-11-${day}T10:${minute}:00.000Z`,
    ...overrides,
  }
}

const range = (count: number, from = 0) => Array.from({ length: count }, (_, i) => liveListing(from + i))

function renderLive(route: string, listings: readonly Listing[]) {
  const store = setupStore({
    listings: {
      ...initialListingsState,
      status: 'succeeded',
      subscriptionId: SUBSCRIPTION,
      isListenerNeeded: true,
      items: [...listings],
    },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </Provider>
  )
  const view = renderHook(
    () => {
      const marketplace = useMarketplaceListings()
      return { ...marketplace, pagination: useLoadMore(marketplace.listings), location: useLocation() }
    },
    { wrapper },
  )
  const emit = (next: readonly Listing[]) =>
    act(() => {
      store.dispatch(
        listingsSnapshotReceived({ subscriptionId: SUBSCRIPTION, listings: [...next], fromCache: false }),
      )
    })
  return { ...view, emit }
}

describe('useMarketplaceListings – live updates (Issue #55)', () => {
  it('keeps the loaded page when a new listing arrives: the count does not jump', () => {
    const initial = range(MARKETPLACE_PAGE_SIZE * 2 + 5)
    const { result, emit } = renderLive('/marketplace?page=2', initial)
    expect(result.current.pagination.shownCount).toBe(MARKETPLACE_PAGE_SIZE * 2)

    emit([...initial, liveListing(900, { createdAt: '2026-12-31T10:00:00.000Z' })])

    expect(result.current.location.search).toBe('?page=2')
    expect(result.current.pagination.shownCount).toBe(MARKETPLACE_PAGE_SIZE * 2)
    expect(result.current.pagination.totalCount).toBe(initial.length + 1)
    // Newest first: the new listing leads the list.
    expect(result.current.pagination.visibleItems[0].id).toBe('live-900')
  })

  it('shows the remaining listings, not an empty page, when the last page shrinks', () => {
    const initial = range(MARKETPLACE_PAGE_SIZE * 2 + 3)
    const { result, emit } = renderLive('/marketplace?page=3', initial)
    expect(result.current.pagination.shownCount).toBe(initial.length)

    // Everything that was on page 3 (and more) is deleted elsewhere.
    const remaining = initial.slice(0, MARKETPLACE_PAGE_SIZE + 4)
    emit(remaining)

    expect(result.current.location.search).toBe('?page=3')
    expect(result.current.pagination.shownCount).toBe(remaining.length)
    expect(result.current.pagination.visibleItems.length).toBeGreaterThan(0)
    expect(result.current.pagination.hasMore).toBe(false)
  })

  it('adds a new listing that matches the filters and leaves out one that does not', () => {
    const initial = [liveListing(1, { title: 'Rower górski' }), liveListing(2, { category: 'home', title: 'Lampa' })]
    const { result, emit } = renderLive('/marketplace?query=rower&category=sports', initial)
    expect(result.current.listings.map((l) => l.id)).toEqual(['live-001'])

    emit([
      ...initial,
      liveListing(3, { title: 'Rower miejski' }),
      liveListing(4, { title: 'Rower stacjonarny', category: 'home' }),
      liveListing(5, { title: 'Hulajnoga' }),
    ])

    expect(result.current.listings.map((l) => l.id).sort()).toEqual(['live-001', 'live-003'])
    expect(result.current.location.search).toBe('?query=rower&category=sports')
  })

  it('follows an edit into and out of the results, and drops sold and deleted listings', () => {
    const bike = liveListing(1, { title: 'Rower' })
    const lamp = liveListing(2, { title: 'Lampa' })
    const { result, emit } = renderLive('/marketplace?query=zolw', [bike, lamp])
    expect(result.current.listings).toEqual([])
    expect(result.current.totalAvailable).toBe(2)

    emit([{ ...lamp, title: 'Żółw z pluszu' }, bike])
    expect(result.current.listings.map((l) => l.id)).toEqual(['live-002'])

    emit([{ ...lamp, title: 'Żółw z pluszu', isSold: true }, bike])
    expect(result.current.listings).toEqual([])
    expect(result.current.totalAvailable).toBe(1)

    emit([])
    expect(result.current.totalAvailable).toBe(0)
  })

  it('sorts live data by date and price, a just-created listing first by date', () => {
    const older = liveListing(1, { price: 300, createdAt: '2026-11-01T10:00:00.000Z' })
    const newer = liveListing(2, { price: 50, createdAt: '2026-11-02T10:00:00.000Z' })
    const { result, emit } = renderLive('/marketplace', [older, newer])
    expect(result.current.listings.map((l) => l.id)).toEqual(['live-002', 'live-001'])

    // The estimate of a pending server timestamp is covered in listingsService.test.ts.
    const saving = liveListing(3, { price: 120, createdAt: '2026-12-16T09:00:00.000Z' })
    emit([older, newer, saving])
    expect(result.current.listings.map((l) => l.id)).toEqual(['live-003', 'live-002', 'live-001'])

    const byPrice = renderLive('/marketplace?sortBy=price-desc', [older, newer, saving])
    expect(byPrice.result.current.listings.map((l) => l.price)).toEqual([300, 120, 50])
  })
})

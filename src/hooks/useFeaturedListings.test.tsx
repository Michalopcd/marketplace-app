// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { describe, expect, it } from 'vitest'
import { mockListings } from '../data/mockListings'
import {
  FETCH_LISTINGS_ERROR,
  initialListingsState,
  selectListingsRetryCount,
} from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import { FEATURED_COUNT, useFeaturedListings } from './useFeaturedListings'

function renderFeatured(store: AppStore, count?: number) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return renderHook(() => useFeaturedListings(count), { wrapper })
}

const loadedStore = () =>
  setupStore({
    listings: { ...initialListingsState, status: 'succeeded', items: [...mockListings] },
  })

describe('useFeaturedListings', () => {
  it('is loading until the listener delivers the first snapshot', () => {
    const { result } = renderFeatured(setupStore())

    expect(result.current.isLoading).toBe(true)
    expect(result.current.listings).toEqual([])
  })

  it('returns the newest available listings, skipping sold ones', () => {
    const { result } = renderFeatured(loadedStore())

    const expected = mockListings
      .filter((listing) => !listing.isSold)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, FEATURED_COUNT)

    expect(result.current.listings.map((l) => l.id)).toEqual(expected.map((l) => l.id))
    expect(result.current).toMatchObject({ isLoading: false, error: null, isStale: false })
  })

  it('respects a custom count', () => {
    const { result } = renderFeatured(loadedStore(), 2)

    expect(result.current.listings).toHaveLength(2)
  })

  it('exposes the listener error and asks for a new subscription on retry', () => {
    const store = setupStore({
      listings: { ...initialListingsState, status: 'failed', error: FETCH_LISTINGS_ERROR },
    })
    const { result } = renderFeatured(store)

    expect(result.current).toMatchObject({ isLoading: false, error: FETCH_LISTINGS_ERROR })

    act(() => result.current.retry())

    expect(selectListingsRetryCount(store.getState())).toBe(1)
  })
})

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { setupStore } from '../redux/store'
import { fakeCatalog } from '../test/fakeCatalog'
import { FEATURED_COUNT, useFeaturedListings } from './useFeaturedListings'

function renderFeatured() {
  const store = setupStore()
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>
  return renderHook(() => useFeaturedListings(), { wrapper })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useFeaturedListings', () => {
  it('is loading until the first answer', () => {
    fakeCatalog()
    expect(renderFeatured().result.current).toMatchObject({ isLoading: true, listings: [] })
  })

  it('asks for the four newest available listings and nothing more', () => {
    const catalog = fakeCatalog(mockListings)
    const { result } = renderFeatured()
    const expected = mockListings
      .filter((listing) => !listing.isSold)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, FEATURED_COUNT)
    expect(result.current.listings.map((l) => l.id)).toEqual(expected.map((l) => l.id))
    expect(result.current).toMatchObject({ isLoading: false, error: null, isStale: false })
    expect(catalog.first.mock.calls.map(([, count]) => count)).toEqual([4])
    expect(catalog.page).not.toHaveBeenCalled()
  })

  it('shows an error and listens again on retry', () => {
    const catalog = fakeCatalog(mockListings)
    const { result } = renderFeatured()
    catalog.fail('Błąd serwera.')
    expect(result.current).toMatchObject({ isLoading: false, error: 'Błąd serwera.' })
    act(() => result.current.retry())
    expect(catalog.first).toHaveBeenCalledTimes(2)
    expect(result.current.listings).toHaveLength(FEATURED_COUNT)
  })
})

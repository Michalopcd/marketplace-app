// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { listingSeen } from '../redux/slices/listingResultsSlice'
import { initialListingsState, LISTINGS_OFFLINE_ERROR } from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import { fakeCatalog } from '../test/fakeCatalog'
import { useListing } from './useListing'

const [first, second] = mockListings

function renderListing(id: string | undefined, store: AppStore = setupStore(), strict = false) {
  const wrapper = ({ children }: { children: ReactNode }) => {
    const app = <Provider store={store}>{children}</Provider>
    return strict ? <StrictMode>{app}</StrictMode> : app
  }
  return renderHook(({ current }) => useListing(current), { wrapper, initialProps: { current: id } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useListing (Issue #84: listens to one document)', () => {
  it('loads the listing by its id and nothing else', () => {
    const catalog = fakeCatalog()
    const { result } = renderListing(first.id)
    expect(result.current).toMatchObject({ isLoading: true, isNotFound: false, listing: null })
    catalog.emit(mockListings)
    expect(result.current).toMatchObject({ isLoading: false, listing: first, error: null, isStale: false })
    expect(catalog.one).toHaveBeenCalledOnce()
    expect(catalog.one.mock.calls[0][0]).toBe(first.id)
    expect(catalog.first).not.toHaveBeenCalled()
  })

  it('returns sold listings too (they stay reachable by link)', () => {
    fakeCatalog(mockListings)
    expect(renderListing(mockListings.find((l) => l.isSold)!.id).result.current.listing?.isSold).toBe(true)
  })

  it('shows a listing opened from a list at once, then its current copy', () => {
    const catalog = fakeCatalog()
    const store = setupStore()
    store.dispatch(listingSeen(first))
    const { result } = renderListing(first.id, store)
    expect(result.current).toMatchObject({ isLoading: false, listing: first })
    catalog.emit([{ ...first, title: 'Nowy tytuł' }])
    expect(result.current.listing?.title).toBe('Nowy tytuł')
  })

  it('shows a listing opened from FAVORITES at once', () => {
    fakeCatalog()
    const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded', items: [first] } })
    expect(renderListing(first.id, store).result.current).toMatchObject({ isLoading: false, listing: first })
  })

  it('says "not found" only when the server said so', () => {
    const catalog = fakeCatalog([], true)
    const { result } = renderListing('missing')
    expect(result.current).toMatchObject({ isNotFound: false, error: LISTINGS_OFFLINE_ERROR })
    catalog.emit([])
    expect(result.current).toMatchObject({ isNotFound: true, error: null, isLoading: false })
  })

  it('reports a listing deleted elsewhere, also when FAVORITES still has a copy', () => {
    const catalog = fakeCatalog(mockListings)
    const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded', items: [first] } })
    const { result } = renderListing(first.id, store)
    catalog.emit([second])
    expect(result.current).toMatchObject({ isNotFound: true, listing: null })
  })

  it('keeps the listing without a connection, marked as possibly out of date', () => {
    const catalog = fakeCatalog(mockListings)
    const { result } = renderListing(first.id)
    catalog.emit([], true)
    expect(result.current).toMatchObject({ listing: first, isStale: true, isNotFound: false, error: null })
  })

  it.each([undefined, 'a/b', 'z ł'])('treats the id %j as not found without asking the server', (id) => {
    const catalog = fakeCatalog(mockListings)
    expect(renderListing(id).result.current).toMatchObject({ isNotFound: true, isLoading: false })
    expect(catalog.one).not.toHaveBeenCalled()
  })

  it('shows an error, not "not found", and listens again on retry', () => {
    const catalog = fakeCatalog(mockListings)
    const { result } = renderListing(first.id)
    catalog.fail('Błąd serwera.')
    expect(result.current).toMatchObject({ error: 'Błąd serwera.', listing: null, isNotFound: false })
    act(() => result.current.retry())
    expect(catalog.one).toHaveBeenCalledTimes(2)
    expect(result.current).toMatchObject({ error: null, listing: first })
  })

  it('ignores a late answer for the previous listing', () => {
    const catalog = fakeCatalog()
    const { result, rerender } = renderListing(first.id)
    const [, lateAnswer] = catalog.one.mock.calls[0]
    rerender({ current: second.id })
    act(() => lateAnswer({ listing: null, fromCache: false }))
    expect(result.current).toMatchObject({ isLoading: true, isNotFound: false })
    catalog.emit(mockListings)
    expect(result.current.listing).toEqual(second)
  })

  it('has one listener, also in StrictMode, and none after leaving', () => {
    const catalog = fakeCatalog(mockListings)
    const { unmount } = renderListing(first.id, setupStore(), true)
    expect(catalog.listeners.size).toBe(1)
    unmount()
    expect(catalog.listeners.size).toBe(0)
  })
})

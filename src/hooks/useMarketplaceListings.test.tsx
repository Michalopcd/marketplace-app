// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { listingSoldChanged, LISTINGS_OFFLINE_ERROR } from '../redux/slices/listingResultsSlice'
import { setupStore } from '../redux/store'
import { cursorAt, fakeCatalog } from '../test/fakeCatalog'
import type { Listing } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE, MAX_PAGE_READS } from '../utils/constants'
import { ListingError } from '../utils/listingErrors'
import { KEEP_LISTENING_MS, MAX_UNUSED_LISTENERS } from './keptListeners'
import { useMarketplaceListings } from './useMarketplaceListings'

function renderMarketplace(route = '/marketplace', { strict = false, store = setupStore() } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => {
    const app = (
      <Provider store={store}>
        <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
      </Provider>
    )
    return strict ? <StrictMode>{app}</StrictMode> : app
  }
  const view = renderHook(
    () => ({ ...useMarketplaceListings(), location: useLocation(), navigate: useNavigate() }),
    { wrapper },
  )
  return { ...view, store, ids: () => view.result.current.listings.map(({ id }) => id) }
}

/** Listing number `n`: the higher, the newer. */
const at = (n: number, changes: Partial<Listing> = {}): Listing => ({
  id: `live-${String(n).padStart(3, '0')}`,
  userId: 'owner-1',
  title: `Rower ${n}`,
  description: 'Ogłoszenie z Firestore.',
  price: 100 + n,
  category: 'sports',
  condition: 'good',
  images: [],
  isSold: false,
  createdAt: new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString(),
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...changes,
})
const range = (count: number, from = 1) => Array.from({ length: count }, (_, i) => at(from + i))
const newest = (listings: readonly Listing[]) =>
  listings.filter((l) => !l.isSold).toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ id }) => id)
const settled = (result: { current: { isLoading: boolean; isLoadingMore: boolean } }) =>
  waitFor(() => expect(result.current.isLoading || result.current.isLoadingMore).toBe(false))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useMarketplaceListings – first page', () => {
  it('is loading until the first answer', () => {
    fakeCatalog()
    const { result } = renderMarketplace()
    expect(result.current).toMatchObject({ isLoading: true, listings: [], error: null })
  })

  it('shows the 20 newest available listings and reads no more than 21', () => {
    const catalog = fakeCatalog(mockListings)
    const { result, ids } = renderMarketplace()
    expect(ids()).toEqual(newest(mockListings).slice(0, MARKETPLACE_PAGE_SIZE))
    expect(result.current).toMatchObject({ isLoading: false, hasMore: true, hasActiveCriteria: false })
    expect(catalog.first.mock.calls[0][1]).toBe(MARKETPLACE_PAGE_SIZE + 1)
    expect(catalog.page).not.toHaveBeenCalled()
  })

  it('applies the filters and sorting from the URL', () => {
    const catalog = fakeCatalog(mockListings)
    const { result } = renderMarketplace('/marketplace?category=fashion&subcategory=women&sortBy=price-asc')
    const { listings } = result.current
    expect(listings.length).toBeGreaterThan(0)
    expect(listings.every((l) => l.category === 'fashion' && l.subcategory === 'women')).toBe(true)
    expect(listings.map((l) => l.price)).toEqual(listings.map((l) => l.price).toSorted((a, b) => a - b))
    expect(result.current).toMatchObject({ activeFilterCount: 1, hasActiveCriteria: true })
    // The server filters, not the app.
    expect(catalog.first.mock.calls[0][0]).toMatchObject({ category: 'fashion', subcategory: 'women', sortBy: 'price-asc' })
  })

  it('tells no matches from an empty catalogue', () => {
    fakeCatalog(mockListings)
    expect(renderMarketplace('/marketplace?query=nieistniejacy-produkt').result.current)
      .toMatchObject({ listings: [], hasMore: false, hasActiveCriteria: true })
    vi.restoreAllMocks()
    fakeCatalog([])
    expect(renderMarketplace().result.current).toMatchObject({ listings: [], hasMore: false, hasActiveCriteria: false })
  })

  it('ignores invalid URL parameters', () => {
    fakeCatalog(mockListings)
    expect(renderMarketplace('/marketplace?category=cars&maxPrice=abc').result.current)
      .toMatchObject({ hasActiveCriteria: false, hasMore: true })
  })

  it('shows an error without listings and listens again on retry', () => {
    const catalog = fakeCatalog(mockListings)
    const { result } = renderMarketplace()
    catalog.fail('Błąd serwera.')
    expect(result.current).toMatchObject({ error: 'Błąd serwera.', listings: [] })
    act(() => result.current.retry())
    expect(catalog.first).toHaveBeenCalledTimes(2)
    expect(result.current).toMatchObject({ error: null })
    expect(result.current.listings).toHaveLength(MARKETPLACE_PAGE_SIZE)
  })

  it('flags cached listings as possibly out of date; an empty cache is a connection error', () => {
    const catalog = fakeCatalog(range(3))
    const { result } = renderMarketplace()
    catalog.emit(range(3), true)
    expect(result.current).toMatchObject({ isStale: true, error: null })
    expect(result.current.listings).toHaveLength(3)
    vi.restoreAllMocks()
    fakeCatalog([], true)
    expect(renderMarketplace().result.current).toMatchObject({ isStale: false, error: LISTINGS_OFFLINE_ERROR })
  })

  it('has one listener, also in StrictMode, and none some time after leaving the page', () => {
    vi.useFakeTimers()
    const catalog = fakeCatalog(range(3))
    const { unmount } = renderMarketplace('/marketplace', { strict: true })
    expect(catalog.listeners.size).toBe(1)
    unmount()
    act(() => vi.advanceTimersByTime(KEEP_LISTENING_MS))
    expect(catalog.listeners.size).toBe(0)
  })
})

describe('useMarketplaceListings – coming back (Issue #84)', () => {
  beforeEach(() => void vi.useFakeTimers())

  it('reads nothing again within the time limit and shows what changed meanwhile', () => {
    const catalog = fakeCatalog(range(3))
    const { store, unmount } = renderMarketplace()
    unmount()
    act(() => vi.advanceTimersByTime(KEEP_LISTENING_MS - 1))
    catalog.emit([at(4), at(3), at(2, { title: 'Nowa nazwa' })])

    const back = renderMarketplace('/marketplace', { store })
    expect(back.result.current).toMatchObject({ isLoading: false, isStale: false })
    expect(back.result.current.listings.map(({ title }) => title)).toEqual(['Rower 4', 'Rower 3', 'Nowa nazwa'])
    expect(catalog.first).toHaveBeenCalledOnce()

    // In use again: the old time limit no longer counts.
    act(() => vi.advanceTimersByTime(KEEP_LISTENING_MS))
    catalog.emit(range(5))
    expect(back.ids()).toHaveLength(5)
  })

  it.each([false, true])('entering and leaving many times needs one listener, and it always ends (StrictMode: %s)', (strict) => {
    const catalog = fakeCatalog(range(3))
    const store = setupStore()
    for (let visit = 0; visit < 10; visit += 1) {
      const { unmount } = renderMarketplace('/marketplace', { store, strict })
      unmount()
      act(() => vi.advanceTimersByTime(KEEP_LISTENING_MS / 2))
      expect(catalog.listeners.size).toBe(1)
    }
    expect(catalog.first).toHaveBeenCalledOnce()
    act(() => vi.advanceTimersByTime(KEEP_LISTENING_MS / 2))
    expect(catalog.listeners.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reads the first page again after the time limit', () => {
    const catalog = fakeCatalog(range(3))
    const { store, unmount } = renderMarketplace()
    unmount()
    act(() => vi.advanceTimersByTime(KEEP_LISTENING_MS))
    catalog.emit(range(4))

    expect(renderMarketplace('/marketplace', { store }).ids()).toHaveLength(4)
    expect(catalog.first).toHaveBeenCalledTimes(2)
  })

  it('going back step by step through the last lists reads none of them again', async () => {
    const catalog = fakeCatalog(range(3))
    const { result } = renderMarketplace()
    for (const query of ['a', 'b']) await act(async () => result.current.setFilters({ query }))
    expect(catalog.first).toHaveBeenCalledTimes(3)
    for (const query of ['a', '']) await act(async () => result.current.setFilters({ query }))
    expect(catalog.first).toHaveBeenCalledTimes(3)
    expect(catalog.listeners.size).toBe(1 + MAX_UNUSED_LISTENERS)
  })

  it('keeps no more than the last few lists listening', async () => {
    const catalog = fakeCatalog(range(3))
    const { result, unmount } = renderMarketplace()
    for (const query of ['a', 'b', 'c', 'd', 'e', 'f']) await act(async () => result.current.setFilters({ query }))
    expect(catalog.listeners.size).toBe(1 + MAX_UNUSED_LISTENERS)
    unmount()
    await Promise.resolve()
    expect(catalog.listeners.size).toBe(MAX_UNUSED_LISTENERS)
  })

  it('a list used again and again keeps its results, however many others were opened between', () => {
    fakeCatalog(range(3))
    const { result, ids } = renderMarketplace()
    for (const query of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      act(() => result.current.setFilters({ query }))
      act(() => result.current.setFilters({ query: '' }))
      expect(result.current.isLoading).toBe(false)
      expect(ids()).toHaveLength(3)
    }
  })

  it('listens again when the connection failed while the page was closed', () => {
    const catalog = fakeCatalog(range(3))
    const { store, unmount } = renderMarketplace()
    unmount()
    catalog.fail('Błąd serwera.')

    const back = renderMarketplace('/marketplace', { store })
    expect(catalog.first).toHaveBeenCalledTimes(2)
    expect(back.result.current).toMatchObject({ error: null })
    expect(back.ids()).toHaveLength(3)
  })

  it('"Spróbuj ponownie" without a connection really asks again', () => {
    const catalog = fakeCatalog([], true)
    const { result } = renderMarketplace()
    act(() => result.current.retry())
    expect(catalog.first).toHaveBeenCalledTimes(2)
    expect(catalog.listeners.size).toBe(1)
  })
})

describe('useMarketplaceListings – next pages', () => {
  it('downloads one more page each time, up to the last listing, without repeats', async () => {
    const all = range(50)
    const catalog = fakeCatalog(all)
    const { result, ids } = renderMarketplace()
    for (const expected of [40, 50]) {
      act(() => result.current.loadMore())
      await settled(result)
      expect(ids()).toEqual(newest(all).slice(0, expected))
    }
    expect(result.current).toMatchObject({ hasMore: false })
    expect(result.current.location.search).toBe('?page=3')
    expect(catalog.page.mock.calls.map(([, { pageSize }]) => pageSize)).toEqual([19, 20])
  })

  it('opens a shared link with several pages', async () => {
    fakeCatalog(range(70))
    const { result, ids } = renderMarketplace('/marketplace?page=3')
    await waitFor(() => expect(result.current.listings).toHaveLength(60))
    expect(ids()).toEqual(newest(range(70)).slice(0, 60))
    expect(result.current.hasMore).toBe(true)
  })

  it('downloads each page once in StrictMode', async () => {
    const catalog = fakeCatalog(range(70))
    const { result } = renderMarketplace('/marketplace?page=3', { strict: true })
    await waitFor(() => expect(result.current.listings).toHaveLength(60))
    expect(catalog.page).toHaveBeenCalledTimes(2)
  })

  it('does not download everything for an absurd page number: the user has to go on', async () => {
    const catalog = fakeCatalog(range(300))
    const { result } = renderMarketplace('/marketplace?page=1000')
    await waitFor(() => expect(result.current.isPaused).toBe(true))
    expect(catalog.page).toHaveBeenCalledTimes(10)
    expect(result.current).toMatchObject({ hasMore: true, isLoadingMore: false })
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.listings).toHaveLength(300))
    expect(result.current.location.search).toBe('?page=1000')
  })

  it('goes on with the first click after a link with as many pages as are downloaded in a row', async () => {
    fakeCatalog(range(300))
    const { result } = renderMarketplace('/marketplace?page=11')
    await waitFor(() => expect(result.current.listings).toHaveLength(220))
    await settled(result)
    expect(result.current.isPaused).toBe(false)
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.listings).toHaveLength(240))
    expect(result.current.location.search).toBe('?page=12')
  })

  it('shows pages already downloaded at once after Back', async () => {
    const catalog = fakeCatalog(range(50))
    const { result } = renderMarketplace()
    act(() => result.current.loadMore())
    await settled(result)
    act(() => result.current.setFilters({ category: 'home' }))
    expect(result.current.listings).toEqual([])

    act(() => void result.current.navigate(-1))

    expect(result.current.location.search).toBe('?page=2')
    expect(result.current).toMatchObject({ isLoading: false, isLoadingMore: false })
    expect(result.current.listings).toHaveLength(40)
    expect(catalog.page).toHaveBeenCalledOnce()
    act(() => void result.current.navigate(-1))
    expect(result.current.listings).toHaveLength(MARKETPLACE_PAGE_SIZE)
  })

  it('keeps the listings when a page fails, and tries the same page again', async () => {
    const catalog = fakeCatalog(range(50))
    const { result } = renderMarketplace()
    catalog.page.mockRejectedValueOnce(new ListingError('Brak sieci.', 'unavailable'))
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.loadMoreError).toBe('Brak sieci.'))
    expect(result.current.listings.length).toBeGreaterThanOrEqual(MARKETPLACE_PAGE_SIZE)
    expect(result.current.isLoadingMore).toBe(false)

    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.listings).toHaveLength(40))
    expect(result.current).toMatchObject({ loadMoreError: null })
    expect(result.current.location.search).toBe('?page=2')
  })
})

describe('useMarketplaceListings – changing filters', () => {
  it('an answer for the previous filters never shows in the new results', async () => {
    const catalog = fakeCatalog([...range(50), at(900, { category: 'home', title: 'Lampa' })])
    const { result, ids } = renderMarketplace('/marketplace?category=sports')
    let answer: (page: Awaited<ReturnType<typeof catalog.page>>) => void = () => {}
    catalog.page.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    act(() => result.current.loadMore())
    expect(result.current.isLoadingMore).toBe(true)

    act(() => result.current.setFilters({ category: 'home' }))
    await act(async () => answer({ listings: range(5), nextCursor: null }))

    expect(ids()).toEqual(['live-900'])
    expect(result.current).toMatchObject({ isLoadingMore: false, hasMore: false })
    expect(result.current.location.search).toBe('?category=home')
  })

  it('a late first page of the previous search is ignored', () => {
    const catalog = fakeCatalog(range(3))
    const { result } = renderMarketplace('/marketplace?query=rower')
    const [, , lateAnswer] = catalog.first.mock.calls[0]
    act(() => result.current.setFilters({ query: 'lampa' }))
    act(() => lateAnswer({ listings: range(3), readIds: [], cursor: null, fromCache: false }))
    expect(result.current.listings).toEqual([])
    // The list on the screen and the previous one, kept for Back.
    expect(catalog.listeners.size).toBe(2)
  })

  it('starts from the first page again', async () => {
    fakeCatalog(range(50))
    const { result } = renderMarketplace('/marketplace?page=2')
    await waitFor(() => expect(result.current.listings).toHaveLength(40))
    act(() => result.current.setFilters({ sortBy: 'price-asc' }))
    expect(result.current.location.search).toBe('?sortBy=price-asc')
    expect(result.current.listings.map((l) => l.price)).toEqual(range(20).map((l) => l.price))
  })
})

describe('useMarketplaceListings – a search that reaches the reading limit', () => {
  const wanted = at(1, { title: 'Rzadki rower' })

  it('pauses with nothing found and goes on when asked, until the end', async () => {
    const catalog = fakeCatalog(range(1))
    catalog.first.mockImplementation((_filters, _count, onNext) => {
      onNext({ listings: [], readIds: ['live-400'], cursor: cursorAt(at(400)), fromCache: false })
      return () => {}
    })
    catalog.page
      .mockResolvedValueOnce({ listings: [], nextCursor: cursorAt(at(300)) })
      .mockResolvedValueOnce({ listings: [wanted], nextCursor: cursorAt(at(200)) })
      .mockResolvedValueOnce({ listings: [], nextCursor: null })
    const { result, ids } = renderMarketplace('/marketplace?query=rzadki')
    // Nothing on the live page is not "no results": the search is still running.
    expect(result.current.isLoading).toBe(true)

    await waitFor(() => expect(result.current.isPaused).toBe(true))
    expect(result.current).toMatchObject({ isLoading: false, listings: [], hasMore: true })
    // The first search reads 100 documents in all, the live page included.
    expect(catalog.page.mock.calls[0][1]).toMatchObject({ maxReads: MAX_PAGE_READS - MARKETPLACE_PAGE_SIZE - 1 })

    act(() => result.current.loadMore())
    await waitFor(() => expect(ids()).toEqual([wanted.id]))
    expect(result.current).toMatchObject({ isPaused: true, hasMore: true })
    expect(catalog.page.mock.calls[1][1]).toMatchObject({ cursor: cursorAt(at(300)), maxReads: MAX_PAGE_READS })

    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.hasMore).toBe(false))
    expect(ids()).toEqual([wanted.id])
    // The page is the same one all the time, only more of it was found.
    expect(result.current.location.search).toBe('?query=rzadki')
    expect(catalog.page).toHaveBeenCalledTimes(3)
  })
})

describe('useMarketplaceListings – live updates', () => {
  it('a new listing leads the list; the later page has no gap and no repeats', async () => {
    const all = range(50)
    const catalog = fakeCatalog(all)
    const { result, ids } = renderMarketplace('/marketplace?page=2')
    await waitFor(() => expect(ids()).toHaveLength(40))

    const next = [...all, at(900), at(901)]
    catalog.emit(next)
    expect(ids()).toEqual(newest(next).slice(0, 40))

    act(() => result.current.loadMore())
    await settled(result)
    expect(ids()).toEqual(newest(next))
  })

  it('a listing added while the next page downloads neither hides nor repeats another', async () => {
    const all = range(50)
    const catalog = fakeCatalog(all)
    const { result, ids } = renderMarketplace()
    act(() => result.current.loadMore())
    const next = [...all, at(900)]
    catalog.emit(next)
    await settled(result)
    expect(ids()).toEqual(newest(next).slice(0, 40))
  })

  it('a listing sold elsewhere leaves the page and the next one fills it', async () => {
    const all = range(50)
    const catalog = fakeCatalog(all)
    const { ids } = renderMarketplace('/marketplace?page=2')
    await waitFor(() => expect(ids()).toHaveLength(40))
    const next = all.map((l) => (l.id === 'live-045' ? { ...l, isSold: true } : l))
    catalog.emit(next)
    await waitFor(() => expect(ids()).toEqual(newest(next).slice(0, 40)))
  })

  it('a sale on this device shows also on a later page', async () => {
    fakeCatalog(range(50))
    const { ids, store } = renderMarketplace('/marketplace?page=2')
    await waitFor(() => expect(ids()).toHaveLength(40))
    act(() => void store.dispatch(listingSoldChanged({ id: 'live-015', isSold: true, updatedAt: 'x' })))
    expect(ids()).not.toContain('live-015')
    await waitFor(() => expect(ids()).toHaveLength(40))
  })

  it('shows the remaining listings, not an empty page, when most are deleted', async () => {
    const all = range(43)
    const catalog = fakeCatalog(all)
    const { result, ids } = renderMarketplace('/marketplace?page=3')
    await waitFor(() => expect(ids()).toHaveLength(43))
    catalog.emit(all.slice(0, 12))
    expect(ids()).toEqual(newest(all.slice(0, 12)))
    expect(result.current).toMatchObject({ hasMore: false })
    expect(result.current.location.search).toBe('?page=3')
  })

  it('follows edits into and out of a search', () => {
    const bike = at(1)
    const lamp = at(2, { title: 'Lampa' })
    const catalog = fakeCatalog([bike, lamp])
    const { ids } = renderMarketplace('/marketplace?query=zolw')
    expect(ids()).toEqual([])
    catalog.emit([{ ...lamp, title: 'Żółw z pluszu' }, bike])
    expect(ids()).toEqual([lamp.id])
    catalog.emit([{ ...lamp, title: 'Żółw z pluszu', isSold: true }, bike])
    expect(ids()).toEqual([])
  })
})

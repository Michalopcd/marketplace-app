// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import * as listingsService from '../services/listingsService'
import type { Listing } from '../types/listing'
import { ListingError } from '../utils/listingErrors'
import { useMyListings } from './useMyListings'

interface Subscription {
  uid: string
  next: listingsService.ListingsSnapshotHandler
  error: listingsService.ListingsErrorHandler
  unsubscribe: ReturnType<typeof vi.fn>
}

function fakeUserListener() {
  const subscriptions: Subscription[] = []
  const spy = vi.spyOn(listingsService, 'subscribeToUserListings').mockImplementation((uid, next, error) => {
    const unsubscribe = vi.fn()
    subscriptions.push({ uid, next, error, unsubscribe })
    return unsubscribe
  })
  return { spy, subscriptions, latest: () => subscriptions[subscriptions.length - 1] }
}

const mine = (id: string, createdAt: string, isSold = false): Listing => ({
  ...mockListings[0],
  id,
  userId: 'uid-1',
  isSold,
  createdAt,
  updatedAt: createdAt,
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useMyListings (Issue #57)', () => {
  it("listens to the user's listings and shows them newest first", () => {
    const listener = fakeUserListener()
    const { result } = renderHook(() => useMyListings('uid-1'))

    expect(listener.latest().uid).toBe('uid-1')
    expect(result.current).toMatchObject({ isLoading: true, error: null, listings: [] })

    act(() => listener.latest().next({
      listings: [mine('a', '2026-12-01T00:00:00Z'), mine('b', '2026-12-03T00:00:00Z'), mine('c', '2026-12-02T00:00:00Z')],
      fromCache: false,
    }))

    expect(result.current.isLoading).toBe(false)
    expect(result.current.listings.map((l) => l.id)).toEqual(['b', 'c', 'a'])
    expect(result.current.isStale).toBe(false)
  })

  it('updates the list with every snapshot, without a reload', () => {
    const listener = fakeUserListener()
    const { result } = renderHook(() => useMyListings('uid-1'))
    act(() => listener.latest().next({ listings: [mine('a', '2026-12-01T00:00:00Z')], fromCache: false }))
    act(() => listener.latest().next({
      listings: [mine('a', '2026-12-01T00:00:00Z', true), mine('n', '2026-12-05T00:00:00Z')],
      fromCache: false,
    }))

    expect(result.current.listings.map((l) => [l.id, l.isSold])).toEqual([['n', false], ['a', true]])
  })

  it('marks cache-only data as possibly out of date', () => {
    const listener = fakeUserListener()
    const { result } = renderHook(() => useMyListings('uid-1'))
    act(() => listener.latest().next({ listings: [mine('a', '2026-12-01T00:00:00Z')], fromCache: true }))
    expect(result.current.isStale).toBe(true)
  })

  it('shows an error without old data and subscribes again on retry', () => {
    const listener = fakeUserListener()
    const { result } = renderHook(() => useMyListings('uid-1'))
    act(() => listener.latest().next({ listings: [mine('a', '2026-12-01T00:00:00Z')], fromCache: false }))
    act(() => listener.latest().error(new ListingError('Brak połączenia.', 'unavailable')))

    expect(result.current).toMatchObject({ error: 'Brak połączenia.', listings: [], isLoading: false })

    const first = listener.latest()
    act(() => result.current.retry())

    expect(first.unsubscribe).toHaveBeenCalledTimes(1)
    expect(listener.subscriptions).toHaveLength(2)
    expect(result.current).toMatchObject({ error: null, isLoading: true })
  })

  it('ignores what a stopped listener still delivers', () => {
    const listener = fakeUserListener()
    const { result } = renderHook(() => useMyListings('uid-1'))
    const old = listener.latest()
    act(() => result.current.retry())

    act(() => old.next({ listings: [mine('stale', '2026-12-01T00:00:00Z')], fromCache: false }))
    act(() => old.error(new ListingError('stary błąd', 'unknown')))

    expect(result.current).toMatchObject({ isLoading: true, error: null, listings: [] })
  })

  it('stops listening on unmount and when the user changes', () => {
    const listener = fakeUserListener()
    const { rerender, unmount } = renderHook(({ uid }) => useMyListings(uid), { initialProps: { uid: 'uid-1' } })
    const first = listener.latest()

    rerender({ uid: 'uid-2' })
    expect(first.unsubscribe).toHaveBeenCalledTimes(1)
    expect(listener.latest().uid).toBe('uid-2')

    unmount()
    expect(listener.latest().unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('leaves exactly one active listener under StrictMode', () => {
    const listener = fakeUserListener()
    renderHook(() => useMyListings('uid-1'), { wrapper: StrictMode })
    const active = listener.subscriptions.filter((s) => s.unsubscribe.mock.calls.length === 0)
    expect(active).toHaveLength(1)
  })

  it('reports an invalid user id as an error instead of crashing', async () => {
    vi.spyOn(listingsService, 'subscribeToUserListings').mockImplementation(() => {
      throw new Error('Nieprawidłowy identyfikator: użytkownik.')
    })
    const { result } = renderHook(() => useMyListings('bad/id'))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.isLoading).toBe(false)
  })
})

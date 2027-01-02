import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, name: string) => ({ name })),
  documentId: vi.fn(() => '__name__'),
  getDocsFromServer: vi.fn(),
  onSnapshot: vi.fn(),
  Timestamp: vi.fn(function (seconds: number, nanoseconds: number) { return { seconds, nanoseconds } }),
  limit: vi.fn((count: number) => ({ limit: count })),
  orderBy: vi.fn((field: string, dir: string) => ({ orderBy: [field, dir] })),
  query: vi.fn((source: unknown, ...constraints: unknown[]) => [...(Array.isArray(source) ? source : []), ...constraints]),
  // The id comes last, after the values the results are sorted by.
  startAfter: vi.fn((...values: unknown[]) => ({ startAfter: values.at(-1), values })),
  where: vi.fn((...args: unknown[]) => ({ where: args })),
}))
vi.mock('./db', () => ({ getFirebaseDb: vi.fn(() => ({})) }))

import { getDocsFromServer, onSnapshot } from 'firebase/firestore'
import { DEFAULT_LISTING_FILTERS } from '../../utils/listingFilters'
import { MAX_PAGE_READS } from '../../utils/constants'
import { getListingsPage, subscribeToFirstListings } from './listingPages'

const time = { toDate: () => new Date('2026-11-01T00:00:00Z'), seconds: 1793491200, nanoseconds: 123456789 }
const item = (id: string, changes: Record<string, unknown> = {}) => ({
  id,
  data: () => ({
    userId: 'u1', title: 'Kurtka', description: 'Opis kurtki zimowej.', price: 10, category: 'home',
    condition: 'good', images: [], isSold: false, createdAt: time, updatedAt: time, ...changes,
  }),
})
const items = (from: number, count: number, changes = {}) =>
  Array.from({ length: count }, (_, i) => item(`l${from + i}`, changes))
const answer = (docs: ReturnType<typeof item>[]) =>
  vi.mocked(getDocsFromServer).mockResolvedValueOnce({ docs, size: docs.length } as never)
const asked = (call: number) => vi.mocked(getDocsFromServer).mock.calls[call][0] as unknown as unknown[]

beforeEach(() => {
  vi.mocked(getDocsFromServer).mockReset()
})

describe('getListingsPage', () => {
  it('asks for one more listing than the page to know if there is a next one', async () => {
    answer(items(0, 21))
    const page = await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 20 })
    expect(page.listings.map(({ id }) => id)).toEqual(items(0, 20).map(({ id }) => id))
    expect(page.nextCursor).not.toBeNull()
    expect(asked(0)).toEqual([{ where: ['isSold', '==', false] }, { orderBy: ['createdAt', 'desc'] },
      { orderBy: ['__name__', 'desc'] }, { limit: 21 }])
  })

  it('goes on after the last listing shown, not after the extra one', async () => {
    answer(items(0, 3))
    const first = await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 2 })
    answer(items(2, 1))
    const second = await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 2, cursor: first.nextCursor })
    expect(asked(1)).toContainEqual({ startAfter: 'l1', values: [{ seconds: 1793491200, nanoseconds: 123456789 }, 'l1'] })
    expect(second.listings.map(({ id }) => id)).toEqual(['l2'])
    expect(second.nextCursor).toBeNull()
  })

  it('leaves out broken documents and asks for more to fill the page', async () => {
    answer([item('l0', { price: 'x' }), item('l1'), item('l2')])
    answer(items(3, 1))
    const page = await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 2 })
    expect(page.listings.map(({ id }) => id)).toEqual(['l1', 'l2'])
    expect(page.nextCursor).not.toBeNull()
  })

  it('checks the whole query itself: Firestore gets only one word', async () => {
    answer([item('l0', { title: 'Kurtka letnia' }), item('l1')])
    const page = await getListingsPage({ ...DEFAULT_LISTING_FILTERS, query: 'kurtka letnia' }, { pageSize: 20 })
    expect(page.listings.map(({ id }) => id)).toEqual(['l0'])
  })

  it('stops at the reading limit with a cursor to go on', async () => {
    vi.mocked(getDocsFromServer).mockImplementation((async (built: unknown[]) => {
      const { limit } = built.find((part) => 'limit' in (part as object)) as { limit: number }
      return { docs: items(0, limit), size: limit }
    }) as never)
    const page = await getListingsPage({ ...DEFAULT_LISTING_FILTERS, query: 'x' }, { pageSize: 20 })
    const read = vi.mocked(getDocsFromServer).mock.calls.reduce(
      (sum, _, i) => sum + (asked(i).find((part) => 'limit' in (part as object)) as { limit: number }).limit, 0)
    expect(read).toBe(MAX_PAGE_READS)
    expect(page.listings).toEqual([])
    expect(page.nextCursor).not.toBeNull()
  })

  it('goes on after the reading limit and finds a match further away', async () => {
    const all = items(0, 150).map((doc, i) => (i === 140 ? item('rare', { title: 'Kurtka XL' }) : doc))
    vi.mocked(getDocsFromServer).mockImplementation((async (built: object[]) => {
      const { limit } = built.find((part) => 'limit' in part) as { limit: number }
      const after = built.find((part) => 'startAfter' in part) as { startAfter: string } | undefined
      const start = after ? all.findIndex(({ id }) => id === after.startAfter) + 1 : 0
      const docs = all.slice(start, start + limit)
      return { docs, size: docs.length }
    }) as never)
    const filters = { ...DEFAULT_LISTING_FILTERS, query: 'x' }

    const first = await getListingsPage(filters, { pageSize: 20 })
    expect(first.listings).toEqual([])
    const second = await getListingsPage(filters, { pageSize: 20, cursor: first.nextCursor })
    expect(second.listings.map(({ id }) => id)).toEqual(['rare'])
    expect(second.nextCursor).toBeNull()
  })

  it('the cursor is plain data (it is kept in Redux) with every sorted value', async () => {
    answer(items(0, 3))
    const filters = { ...DEFAULT_LISTING_FILTERS, sortBy: 'price-asc' as const }
    const first = await getListingsPage(filters, { pageSize: 2 })
    expect(first.nextCursor).toEqual({ id: 'l1', price: 10, createdAt: { seconds: 1793491200, nanoseconds: 123456789 } })
    answer([])
    await getListingsPage(filters, { pageSize: 2, cursor: first.nextCursor })
    expect(asked(1)).toContainEqual({ startAfter: 'l1', values: [10, { seconds: 1793491200, nanoseconds: 123456789 }, 'l1'] })
  })

  it('reads less when part of the limit was already used', async () => {
    answer(items(0, 21))
    answer(items(21, 9))
    const page = await getListingsPage({ ...DEFAULT_LISTING_FILTERS, query: 'x' }, { pageSize: 3, maxReads: 30 })
    // A search reads whole portions, not three documents at a time.
    expect([asked(0), asked(1)].map((parts) => parts.at(-1))).toEqual([{ limit: 21 }, { limit: 9 }])
    expect(page.nextCursor).toMatchObject({ id: 'l29' })
  })

  it('reports a failed read as a ListingError', async () => {
    vi.mocked(getDocsFromServer).mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'unavailable' }))
    await expect(getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 20 })).rejects.toMatchObject({
      name: 'ListingError', code: 'unavailable',
    })
  })
})

describe('subscribeToFirstListings', () => {
  const snapshot = (docs: ReturnType<typeof item>[], fromCache = false) => ({ docs, size: docs.length, metadata: { fromCache } })
  const listen = (filters = DEFAULT_LISTING_FILTERS) => {
    const stop = vi.fn()
    vi.mocked(onSnapshot).mockReturnValueOnce(stop as never)
    const onNext = vi.fn()
    const onError = vi.fn()
    const unsubscribe = subscribeToFirstListings(filters, 3, onNext, onError)
    const [built, , next, fail] = vi.mocked(onSnapshot).mock.calls.at(-1) as unknown as [unknown[], unknown, (s: unknown) => void, (e: unknown) => void]
    return { stop, unsubscribe, onNext, onError, built, next, fail }
  }

  it('listens to as many listings as asked, not to the collection', () => {
    const { built, unsubscribe, stop } = listen()
    expect(built).toContainEqual({ limit: 3 })
    unsubscribe()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('gives a cursor only when there may be more', () => {
    const { next, onNext } = listen()
    next(snapshot(items(0, 3)))
    expect(onNext).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: expect.objectContaining({ id: 'l2' }), fromCache: false }))
    next(snapshot(items(0, 2), true))
    expect(onNext).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: null, fromCache: true }))
  })

  it('checks the whole query, and goes on after the last document even if it does not match', () => {
    const { next, onNext } = listen({ ...DEFAULT_LISTING_FILTERS, query: 'kurtka letnia' })
    next(snapshot([item('l0', { title: 'Kurtka letnia' }), item('l1'), item('l2')]))
    const [{ listings, readIds, cursor }] = onNext.mock.lastCall!
    expect(listings.map(({ id }: { id: string }) => id)).toEqual(['l0'])
    expect(readIds).toEqual(['l0', 'l1', 'l2'])
    expect(cursor.id).toBe('l2')
  })

  it('reports an error as a ListingError', () => {
    const { fail, onError } = listen()
    fail(Object.assign(new Error('x'), { code: 'permission-denied' }))
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ name: 'ListingError', code: 'permission-denied' }))
  })
})

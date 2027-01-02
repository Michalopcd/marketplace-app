import { describe, expect, it } from 'vitest'
import type { Listing } from '../../types/listing'
import { cursorAt } from '../../test/fakeCatalog'
import {
  batchFailed,
  batchReceived,
  batchStarted,
  firstPageFailed,
  firstPageReceived,
  firstPageRequested,
  firstPageStopped,
  initialListingResultsState,
  listingRemoved,
  listingResultsReducer,
  listingSoldChanged,
  listingUpserted,
  MAX_KEPT_RESULTS,
  MAX_UNATTENDED_BATCHES,
  resultsContinued,
  type ListingResultsState,
} from './listingResultsSlice'

/** Listing number `n`: the higher, the newer. */
const at = (n: number, changes: Partial<Listing> = {}): Listing => ({
  id: `l${n}`, userId: 'u1', title: `Rzecz ${n}`, description: 'Opis', price: n, category: 'home', condition: 'good',
  images: [], isSold: false, createdAt: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(), updatedAt: '2026-01-01T00:00:00.000Z',
  ...changes,
})
const down = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => at(from - i))
const run = (actions: Parameters<typeof listingResultsReducer>[1][], start: ListingResultsState = initialListingResultsState) =>
  actions.reduce(listingResultsReducer, start)

const KEY = 'k'
const requested = firstPageRequested({ key: KEY, subscriptionId: 's1' })
/** The live first page: full when it has as many listings as were asked for. */
const received = (listings: Listing[], { full = true, fromCache = false, subscriptionId = 's1', read = listings } = {}) =>
  firstPageReceived({
    key: KEY, subscriptionId, sortBy: 'newest', listings, readIds: read.map(({ id }) => id),
    cursor: full ? cursorAt(read.at(-1)!) : null, fromCache,
  })
const batch = (listings: Listing[], next: Listing | null, requestedCount = listings.length, batchId = 'b1') =>
  batchReceived({ key: KEY, batchId, requested: requestedCount, listings, nextCursor: next && cursorAt(next) })
const started = (batchId = 'b1') => batchStarted({ key: KEY, batchId })
const ids = (state: ListingResultsState) => state.results[KEY].ids
const sorted = (state: ListingResultsState) => ids(state).toSorted()

describe('listingResultsSlice – first page', () => {
  it('goes from loading to the listings and keeps their copies', () => {
    const loading = run([requested])
    expect(loading.results[KEY].status).toBe('loading')
    const state = run([received(down(10, 6))], loading)
    expect(state.results[KEY]).toMatchObject({ status: 'succeeded', ids: ['l10', 'l9', 'l8', 'l7', 'l6'] })
    expect(state.known.l10.title).toBe('Rzecz 10')
  })

  it('ignores answers of a replaced or stopped listener', () => {
    const replaced = run([requested, firstPageRequested({ key: KEY, subscriptionId: 's2' }), received(down(10, 6))])
    expect(replaced.results[KEY].status).toBe('loading')
    const stopped = run([requested, firstPageStopped({ key: KEY, subscriptionId: 's1' }), received(down(10, 6))])
    expect(ids(stopped)).toEqual([])
  })

  it('keeps the old listings on the screen when the same results are opened again', () => {
    const state = run([requested, received(down(10, 6)), firstPageStopped({ key: KEY, subscriptionId: 's1' }),
      firstPageRequested({ key: KEY, subscriptionId: 's2' })])
    expect(state.results[KEY].status).toBe('succeeded')
    expect(ids(state)).toHaveLength(5)
  })

  it('drops the listings when the listener fails', () => {
    const state = run([requested, received(down(10, 6)), firstPageFailed({ key: KEY, subscriptionId: 's1', error: 'Błąd' })])
    expect(state.results[KEY]).toMatchObject({ status: 'failed', error: 'Błąd', ids: [], cursor: null })
  })

  it('an empty answer from the cache does not clear listings already shown', () => {
    const state = run([requested, received(down(10, 6)),
      firstPageReceived({ key: KEY, subscriptionId: 's1', sortBy: 'newest', listings: [], readIds: [], cursor: null, fromCache: true })])
    expect(state.results[KEY].isFromCache).toBe(true)
    expect(ids(state)).toHaveLength(5)
  })

  it(`keeps the last ${MAX_KEPT_RESULTS} results, so Back shows them at once`, () => {
    const opened = Array.from({ length: MAX_KEPT_RESULTS + 1 }, (_, i) => firstPageRequested({ key: `k${i}`, subscriptionId: `s${i}` }))
    const state = run(opened)
    expect(Object.keys(state.results)).toHaveLength(MAX_KEPT_RESULTS)
    expect(state.results.k0).toBeUndefined()
  })
})

describe('listingResultsSlice – next pages', () => {
  const twoPages = () => run([requested, received(down(20, 16)), started(), batch(down(15, 11), at(11))])

  it('adds the next page and remembers where the following one starts', () => {
    const state = twoPages()
    expect(ids(state)).toEqual(down(20, 11).map(({ id }) => id))
    expect(state.results[KEY].cursor?.id).toBe('l11')
  })

  it('has no duplicates when a page repeats a listing', () => {
    const state = run([requested, received(down(20, 16)), started(), batch(down(17, 13), null)])
    expect(sorted(state)).toEqual(down(20, 13).map(({ id }) => id).toSorted())
  })

  it('a status saved after the listing was removed does not bring it back', () => {
    const state = run([listingUpserted(at(1)), listingRemoved('l1'), listingSoldChanged({ id: 'l1', isSold: true, updatedAt: '' })])
    expect(state.known).toEqual({})
  })

  it('a new listing pushes one out of the live page, not out of the results', () => {
    const state = run([received([at(21), ...down(20, 17)])], twoPages())
    expect(sorted(state)).toEqual(down(21, 11).map(({ id }) => id).toSorted())
    expect(state.results[KEY].cursor?.id).toBe('l11')
  })

  it('a new listing during the download of a page loses nothing', () => {
    const state = run([requested, received(down(20, 16)), started(), received([at(21), ...down(20, 17)]), batch(down(15, 11), null)])
    expect(sorted(state)).toEqual(down(21, 11).map(({ id }) => id).toSorted())
  })

  it('a listing sold elsewhere leaves the results; the one that takes its place is not repeated', () => {
    const state = run([received([at(20), at(19), at(17), at(16), at(15)])], twoPages())
    expect(ids(state)).not.toContain('l18')
    expect(ids(state)).toHaveLength(9)
  })

  it('starts again when so many listings arrived that there may be a gap', () => {
    const state = run([received(down(40, 36))], twoPages())
    expect(ids(state)).toEqual(down(40, 36).map(({ id }) => id))
    expect(state.results[KEY].cursor?.id).toBe('l36')
  })

  it('a search with no match on the first page also starts again when a match could be in the gap', () => {
    const paused = run([requested, received([], { read: down(20, 16) }), started(), batch([], at(11), 5)])
    const oneNew = run([received([], { read: down(21, 17) })], paused)
    expect(oneNew.results[KEY]).toMatchObject({ isPaused: true, cursor: { id: 'l11' } })
    // l21–l35 are neither on the new first page nor in what was checked before.
    const manyNew = run([received([], { read: down(40, 36) })], paused)
    expect(manyNew.results[KEY]).toMatchObject({ isPaused: false, hasBatches: false, cursor: { id: 'l36' } })
  })

  it('keeps the later pages when only the matches of the first page changed', () => {
    const pages = run([requested, received([at(20)], { read: down(20, 16) }), started(), batch([at(12)], at(11))])
    const state = run([received([at(21)], { read: [at(21), ...down(19, 16)] })], pages)
    expect(ids(state)).toEqual(['l21', 'l12'])
    expect(state.results[KEY].cursor?.id).toBe('l11')
  })

  it('starts again when everything fits on the first page', () => {
    const state = run([received(down(20, 18), { full: false })], twoPages())
    expect(ids(state)).toEqual(['l20', 'l19', 'l18'])
    expect(state.results[KEY]).toMatchObject({ cursor: null, isPaused: false })
  })

  it('downloads one page at a time and ignores an outdated answer', () => {
    const second = run([requested, received(down(20, 16)), started('b1'), started('b2')])
    expect(second.results[KEY].batchId).toBe('b1')
    const outdated = run([received(down(40, 36)), batch(down(15, 11), null)], second)
    expect(ids(outdated)).toEqual(down(40, 36).map(({ id }) => id))
  })

  it('pauses when the reading limit came before enough matches, until the user goes on', () => {
    const paused = run([requested, received(down(20, 16)), started(), batch([at(9)], at(3), 5)])
    expect(paused.results[KEY].isPaused).toBe(true)
    expect(run([resultsContinued(KEY)], paused).results[KEY].isPaused).toBe(false)
  })

  it('does not pause at the end of the results', () => {
    expect(run([requested, received(down(20, 16)), started(), batch([at(9)], null, 5)]).results[KEY].isPaused).toBe(false)
  })

  it(`pauses after ${MAX_UNATTENDED_BATCHES} pages downloaded without the user (e.g. ?page=1000)`, () => {
    let state = run([requested, received(down(1000, 996))])
    for (let i = 0; i < MAX_UNATTENDED_BATCHES; i++) {
      expect(state.results[KEY].isPaused).toBe(false)
      state = run([started(`b${i}`), batch([at(900 - i)], at(900 - i), 1, `b${i}`)], state)
    }
    expect(state.results[KEY].isPaused).toBe(true)
  })

  it('a failed page keeps the listings and can be tried again', () => {
    const failed = run([requested, received(down(20, 16)), started(), batchFailed({ key: KEY, batchId: 'b1', error: 'Błąd' })])
    expect(failed.results[KEY]).toMatchObject({ batchId: null, batchError: 'Błąd', status: 'succeeded' })
    expect(ids(failed)).toHaveLength(5)
    expect(run([resultsContinued(KEY)], failed).results[KEY].batchError).toBeNull()
  })
})

describe('listingResultsSlice – copies of listings', () => {
  it('follows the user\'s own saves', () => {
    const state = run([listingUpserted(at(1)), listingUpserted(at(1, { title: 'Nowy' })), listingSoldChanged({ id: 'l1', isSold: true, updatedAt: 'x' })])
    expect(state.known.l1).toMatchObject({ title: 'Nowy', isSold: true, updatedAt: 'x' })
    expect(run([listingRemoved('l1')], state).known.l1).toBeUndefined()
    expect(run([listingRemoved('l1')], state).known.l1).toBeUndefined()
  })
})

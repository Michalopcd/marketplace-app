/**
 * Issue #84 – pages of listings queried by Firestore (`getListingsPage`) on the local emulator.
 * Every result is compared with the app's own filters on the same listings. The listings live in
 * a separate demo project, so nothing else in the emulator changes the pages or is cleared.
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectFirestoreEmulator, deleteDoc, doc, getFirestore, setDoc, Timestamp, updateDoc, writeBatch, type Firestore, type Query, type QuerySnapshot } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const reads = vi.hoisted(() => ({ documents: 0 }))
vi.mock('../../src/services/firebase', () => ({ isFirestoreAvailable: () => true, currentUserId: () => null }))
vi.mock('../../src/services/firestore/db', () => ({ getFirebaseDb: vi.fn() }))
vi.mock('firebase/firestore', async (original) => {
  const real = await original<typeof import('firebase/firestore')>()
  return {
    ...real,
    // A listener is billed for each document it receives, then for each one that changes.
    onSnapshot: (target: unknown, options: object, next: (snapshot: unknown) => void, error: () => void) =>
      real.onSnapshot(target as Query, options, (snapshot: QuerySnapshot) => {
        reads.documents += 'docChanges' in snapshot
          ? snapshot.docChanges().filter(({ type }) => type !== 'removed').length
          : Number(!(snapshot as { metadata: { fromCache: boolean } }).metadata.fromCache)
        next(snapshot)
      }, error),
    getDocsFromServer: async (...args: Parameters<typeof real.getDocsFromServer>) => {
      const snapshot = await real.getDocsFromServer(...args)
      // Firestore bills at least one read, also for an empty result.
      reads.documents += Math.max(1, snapshot.size)
      return snapshot
    },
  }
})

import { mockListings } from '../../src/data/mockListings'
import { getFirebaseDb } from '../../src/services/firestore/db'
import {
  getListingsPage,
  subscribeToFirstListings,
  subscribeToListing,
  subscribeToListingsByIds,
  subscribeToUserListings,
  type FirstListings,
  type ListingsCursor,
  type ListingSnapshot,
  type ListingsSnapshot,
} from '../../src/services/listingsService'
import type { Listing, ListingFilters } from '../../src/types/listing'
import { CATEGORIES, CONDITIONS, MAX_LIST_READS, SORT_OPTIONS } from '../../src/utils/constants'
import { applyListingFilters, DEFAULT_LISTING_FILTERS } from '../../src/utils/listingFilters'
import { searchTokens } from '../../src/utils/searchText'

const PAGES_PROJECT = 'demo-listing-pages'
let apps: FirebaseApp[] = []
let ownerDb: Firestore

/** `owner` skips the Security Rules of the emulator (test data only); a visitor does not. */
function connect(as: 'owner' | 'visitor') {
  const app = initializeApp({ apiKey: 'demo-api-key', projectId: PAGES_PROJECT }, `${as}-${crypto.randomUUID()}`)
  apps.push(app)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', 8080, as === 'owner' ? { mockUserToken: 'owner' } : {})
  return db
}

/** Clears only this file's own demo project, never the shared one. */
async function clearPagesProject() {
  const url = `http://127.0.0.1:8080/emulator/v1/projects/${PAGES_PROJECT}/databases/(default)/documents`
  const response = await fetch(url, { method: 'DELETE' })
  if (!response.ok) throw new Error(`Clearing ${PAGES_PROJECT} failed: ${response.status}`)
}

/** The sample catalogue four times, each with its own time and price. */
const samples: Listing[] = Array.from({ length: 4 }, (_, round) => round).flatMap((round) =>
  mockListings.map((listing, i) => ({
    ...listing,
    id: `page-${round}-${listing.id}`,
    price: Math.round((listing.price + (round % 2) * 10) * 100) / 100,
    images: [],
    createdAt: new Date(Date.UTC(2026, 10, 1, 0, round * 30 + ((i * 7) % mockListings.length))).toISOString(),
    updatedAt: listing.updatedAt,
  })),
)

/** An emoji next to letters: cut in half in a token, it would make the save hang. */
const withEmoji: Listing = {
  ...samples[0],
  id: 'page-emoji',
  title: 'Super😀 kurtka 😀😀!',
  isSold: false,
  // A time of its own: Firestore orders equal times by descending id, the app by ascending id.
  createdAt: new Date(Date.UTC(2026, 10, 2)).toISOString(),
}
const listings = [...samples, withEmoji]

const ids = (items: readonly Listing[]) => items.map(({ id }) => id)
const filtersWith = (patch: Partial<ListingFilters>): ListingFilters => ({ ...DEFAULT_LISTING_FILTERS, ...patch })
const expected = (filters: ListingFilters) => ids(applyListingFilters(listings.filter(({ isSold }) => !isSold), filters))

/** A listing as the app stores it. */
const stored = ({ createdAt, updatedAt, ...fields }: Listing) => ({
  ...fields,
  searchTokens: searchTokens(fields.title, fields.description),
  createdAt: Timestamp.fromDate(new Date(createdAt)),
  updatedAt: Timestamp.fromDate(new Date(updatedAt)),
})

async function allPages(filters: ListingFilters, pageSize = 20) {
  const pages: string[][] = []
  let cursor: ListingsCursor | null = null
  do {
    const page = await getListingsPage(filters, { pageSize, cursor })
    pages.push(ids(page.listings))
    cursor = page.nextCursor
  } while (cursor !== null && pages.length < 50)
  return pages
}

beforeAll(async () => {
  await clearPagesProject()
  ownerDb = connect('owner')
  const batch = writeBatch(ownerDb)
  for (const listing of listings) batch.set(doc(ownerDb, 'listings', listing.id), stored(listing))
  await batch.commit()
  vi.mocked(getFirebaseDb).mockReturnValue(connect('visitor'))
})
afterAll(async () => {
  await clearPagesProject()
  await Promise.all(apps.map((app) => deleteApp(app)))
  apps = []
})
beforeEach(() => {
  reads.documents = 0
})

describe('getListingsPage', () => {
  it('returns 20 listings a page, without gaps or repeats, up to the last one', async () => {
    const pages = await allPages(DEFAULT_LISTING_FILTERS)
    expect(pages.flat()).toEqual(expected(DEFAULT_LISTING_FILTERS))
    expect(pages.slice(0, -1).every((page) => page.length === 20)).toBe(true)
  })

  it('has no next page when the results end exactly with a page', async () => {
    const total = expected(DEFAULT_LISTING_FILTERS).length
    const page = await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: total })
    expect(page.listings).toHaveLength(total)
    expect(page.nextCursor).toBeNull()
  })

  it('reads one page, not the collection: 21 documents for 20 listings', async () => {
    await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 20 })
    expect(reads.documents).toBe(21)
    reads.documents = 0
    await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 4 })
    expect(reads.documents).toBe(5)
  })

  it.each(SORT_OPTIONS)('gives the same results as the app\'s filters, sorted by %s', async (sortBy) => {
    const combinations = [null, ...CATEGORIES].flatMap((category) =>
      [null, ...CONDITIONS].flatMap((condition) =>
        [{}, { minPrice: 50 }, { minPrice: 40, maxPrice: 200 }].map((range) => filtersWith({ category, condition, sortBy, ...range })),
      ),
    )
    combinations.push(filtersWith({ category: 'fashion', subcategory: 'women', sortBy }))
    await Promise.all(combinations.map(async (filters) => {
      expect((await allPages(filters)).flat(), JSON.stringify(filters)).toEqual(expected(filters))
    }))
  })

  it.each(['kurtka', 'kurtki', 'KURTEK', 'urtk', 'skórzana torba', 'torba skorzana', 'stan', 'do', 'a', 'nie-ma-takiego', 'super😀', '😀'])(
    'searches "%s" like the app\'s filters, with every sorting and a filter',
    async (query) => {
      for (const sortBy of SORT_OPTIONS) {
        const filters = filtersWith({ query, sortBy })
        expect((await allPages(filters)).flat()).toEqual(expected(filters))
      }
      const narrowed = filtersWith({ query, category: 'fashion', maxPrice: 300 })
      expect((await allPages(narrowed)).flat()).toEqual(expected(narrowed))
    },
  )

  it('reads at most 100 documents when nothing matches', async () => {
    const filters = filtersWith({ query: '~' })
    const page = await getListingsPage(filters, { pageSize: 20 })
    expect(page.listings).toEqual([])
    expect(reads.documents).toBeLessThanOrEqual(100)
  })

  it('reports how many documents typical searches read', async () => {
    const report: string[] = []
    for (const query of ['kurtka', 'kurtki', 'torba skórzana', 'rower', 'stan']) {
      reads.documents = 0
      const { listings: found } = await getListingsPage(filtersWith({ query }), { pageSize: 20 })
      report.push(`READS|${query}: ${found.length} found, ${reads.documents} read`)
      expect(reads.documents).toBeLessThanOrEqual(100)
    }
    console.log(report.join('\n'))
  })
})

describe('the live first page and one listing', () => {
  /** The latest answer from the server, and a way to stop. */
  function listenFirst(filters: ListingFilters, count: number) {
    const pages: FirstListings[] = []
    const stop = subscribeToFirstListings(filters, count, (page) => pages.push(page), (error) => { throw error })
    return { stop, last: () => pages.findLast(({ fromCache }) => !fromCache) }
  }

  it.each([['MARKETPLACE', 21], ['HOME', 4]])('%s reads %i documents', async (_view, count) => {
    const first = listenFirst(DEFAULT_LISTING_FILTERS, count)
    await vi.waitFor(() => expect(first.last()).toBeDefined(), 5000)
    first.stop()
    expect(ids(first.last()!.listings)).toEqual(expected(DEFAULT_LISTING_FILTERS).slice(0, count))
    expect(reads.documents).toBe(count)
  })

  it.each(SORT_OPTIONS)('the next pages continue after it without gaps or repeats, sorted by %s', async (sortBy) => {
    const filters = filtersWith({ sortBy })
    const first = listenFirst(filters, 21)
    await vi.waitFor(() => expect(first.last()).toBeDefined(), 5000)
    first.stop()
    const next = await getListingsPage(filters, { pageSize: 19, cursor: first.last()!.cursor })
    expect([...ids(first.last()!.listings), ...ids(next.listings)]).toEqual(expected(filters).slice(0, 40))
    // 21 for the first page, 20 for the second.
    expect(reads.documents).toBe(41)
  })

  it('a listing added meanwhile comes live; the page after the old cursor stays the same', async () => {
    const added: Listing = { ...samples[0], id: 'page-added', title: 'Nowe', isSold: false, createdAt: new Date(Date.UTC(2026, 10, 3)).toISOString() }
    const first = listenFirst(DEFAULT_LISTING_FILTERS, 21)
    try {
      await vi.waitFor(() => expect(first.last()).toBeDefined(), 5000)
      const { cursor } = first.last()!
      await setDoc(doc(ownerDb, 'listings', added.id), stored(added))
      await vi.waitFor(() => expect(first.last()!.listings[0].id).toBe(added.id), 5000)
      // Only the new listing is read again, not the page.
      expect(reads.documents).toBe(22)
      const next = await getListingsPage(DEFAULT_LISTING_FILTERS, { pageSize: 19, cursor })
      expect(ids(next.listings)).toEqual(expected(DEFAULT_LISTING_FILTERS).slice(21, 40))
    } finally {
      first.stop()
      await deleteDoc(doc(ownerDb, 'listings', added.id))
    }
  })

  it('FAVORITES: 20 ids cost at most 20 reads, sold ones included; a change costs one more', async () => {
    const wanted = [...samples.slice(0, 19).map(({ id }) => id), 'page-deleted']
    const answers: ListingsSnapshot[] = []
    const stop = subscribeToListingsByIds(wanted, (answer) => answers.push(answer), (error) => { throw error })
    const last = () => answers.findLast(({ fromCache }) => !fromCache)?.listings
    await vi.waitFor(() => expect(last()).toBeDefined(), 5000)
    expect(ids(last()!).toSorted()).toEqual(wanted.slice(0, 19).toSorted())
    expect(samples.slice(0, 19).some(({ isSold }) => isSold)).toBe(true)
    expect(reads.documents).toBe(19)

    await updateDoc(doc(ownerDb, 'listings', wanted[0]), { price: 7 })
    await vi.waitFor(() => expect(last()!.find(({ id }) => id === wanted[0])?.price).toBe(7), 5000)
    await updateDoc(doc(ownerDb, 'listings', wanted[0]), { price: samples[0].price })
    stop()
    expect(reads.documents).toBeLessThanOrEqual(21)
  })

  it('"Moje ogłoszenia": only the newest ones, up to the limit', async () => {
    const own = Array.from({ length: MAX_LIST_READS + 5 }, (_, i): Listing => ({
      ...samples[0],
      id: `mine-${i}`,
      userId: 'busy-owner',
      isSold: true,
      createdAt: new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString(),
    }))
    const save = writeBatch(ownerDb)
    for (const listing of own) save.set(doc(ownerDb, 'listings', listing.id), stored(listing))
    await save.commit()
    const answers: ListingsSnapshot[] = []
    const stop = subscribeToUserListings('busy-owner', (answer) => answers.push(answer), (error) => { throw error })
    try {
      await vi.waitFor(() => expect(answers.at(-1)?.fromCache).toBe(false), 5000)
      expect(ids(answers.at(-1)!.listings)).toEqual(ids(own).toReversed().slice(0, MAX_LIST_READS))
      expect(reads.documents).toBe(MAX_LIST_READS)
    } finally {
      stop()
      const remove = writeBatch(ownerDb)
      for (const { id } of own) remove.delete(doc(ownerDb, 'listings', id))
      await remove.commit()
    }
  })

  it('follows one listing: one read, its changes and its deletion', async () => {
    const own: Listing = { ...samples[0], id: 'page-own', isSold: true, title: 'Przed zmianą' }
    await setDoc(doc(ownerDb, 'listings', own.id), stored(own))
    const answers: ListingSnapshot[] = []
    const stop = subscribeToListing(own.id, (answer) => answers.push(answer), (error) => { throw error })
    const title = () => answers.at(-1)?.listing?.title
    await vi.waitFor(() => expect(title()).toBe('Przed zmianą'), 5000)
    expect(reads.documents).toBe(1)
    await updateDoc(doc(ownerDb, 'listings', own.id), { title: 'Po zmianie' })
    await vi.waitFor(() => expect(title()).toBe('Po zmianie'), 5000)
    await deleteDoc(doc(ownerDb, 'listings', own.id))
    await vi.waitFor(() => expect(answers.at(-1)).toMatchObject({ listing: null, fromCache: false }), 5000)
    stop()
  })
})

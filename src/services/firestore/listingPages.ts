import {
  collection,
  documentId,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore'
import type { Listing, ListingFilters } from '../../types/listing'
import { MARKETPLACE_PAGE_SIZE, MAX_LIST_READS, MAX_PAGE_READS } from '../../utils/constants'
import { toListingError } from '../../utils/listingErrors'
import { matchesSearch } from '../../utils/searchText'
import { getFirebaseDb } from './db'
import { docToListing, LISTINGS_COLLECTION, listenOrReport, type ListingsErrorHandler } from './listings'
import { listingsQuerySpec } from './listingsQuery'

/** The last document already read: the next page starts after it. Plain data, kept in Redux. */
export interface ListingsCursor {
  id: string
  price: number
  /** The exact time: the ISO text of a listing has milliseconds only. */
  createdAt: { seconds: number; nanoseconds: number }
}

export interface ListingsPage {
  listings: Listing[]
  /**
   * Continues after this page; `null` at the end. A rare search can reach MAX_PAGE_READS with
   * fewer listings than asked for, even none, and still have a next page.
   */
  nextCursor: ListingsCursor | null
}

export interface ListingsPageOptions {
  pageSize: number
  cursor?: ListingsCursor | null
  /** The most documents to read (default: MAX_PAGE_READS). */
  maxReads?: number
}

/** One delivery of the live first page. */
export interface FirstListings {
  listings: Listing[]
  /** Every document read, also those a search left out: shows whether two deliveries overlap. */
  readIds: string[]
  /** Continues after this page; `null` when it holds all the results. */
  cursor: ListingsCursor | null
  /** From the local cache, not the server (e.g. offline): it may be out of date. */
  fromCache: boolean
}

const cursorOf = (item: QueryDocumentSnapshot): ListingsCursor => {
  // A listing being saved has no server time yet: estimated, as in the listings themselves.
  const { price, createdAt } = item.data({ serverTimestamps: 'estimate' })
  return { id: item.id, price, createdAt: { seconds: createdAt.seconds, nanoseconds: createdAt.nanoseconds } }
}

/** The query of `filters` without a limit, and how to continue it after a cursor. */
function listingsQuery(filters: ListingFilters): {
  base: Query<DocumentData>
  from: (cursor: ListingsCursor) => ReturnType<typeof startAfter>
} {
  const spec = listingsQuerySpec(filters)
  // Firestore adds the id at the end anyway, in this direction; named so a cursor can hold it.
  const idDirection = spec.orderBy[spec.orderBy.length - 1][1]
  return {
    base: query(
      collection(getFirebaseDb(), LISTINGS_COLLECTION),
      ...spec.where.map(([field, op, value]) => where(field, op, value)),
      ...spec.orderBy.map(([field, direction]) => orderBy(field, direction)),
      orderBy(documentId(), idDirection),
    ),
    from: ({ id, price, createdAt }) =>
      startAfter(
        ...spec.orderBy.map(([field]) =>
          field === 'price' ? price : new Timestamp(createdAt.seconds, createdAt.nanoseconds),
        ),
        id,
      ),
  }
}

/**
 * The first `count` documents of the results, live (Issue #84). A search may show fewer: the
 * listings that fail the full check are left out, and the cursor goes on after them.
 *
 * @returns A function that stops the listener.
 */
export function subscribeToFirstListings(
  filters: ListingFilters,
  count: number,
  onNext: (page: FirstListings) => void,
  onError: ListingsErrorHandler,
): Unsubscribe {
  return listenOrReport(
    () =>
      onSnapshot(
        query(listingsQuery(filters).base, limit(count)),
        // Cache/server changes are reported too, so the UI knows when the data is current again.
        { includeMetadataChanges: true },
        ({ docs, metadata }) => {
          const last = docs.at(-1)
          onNext({
            listings: docs
              .map((item) => docToListing(item.id, item.data({ serverTimestamps: 'estimate' })))
              .filter((listing): listing is Listing => listing !== null && matchesSearch(listing, filters.query)),
            readIds: docs.map(({ id }) => id),
            cursor: last !== undefined && docs.length === count ? cursorOf(last) : null,
            fromCache: metadata.fromCache,
          })
        },
        (error) => onError(toListingError(error)),
      ),
    onError,
  )
}

/**
 * One page of available listings, filtered and sorted by Firestore (Issue #84), so the app does
 * not download the whole collection. It reads one listing more than the page, to know whether
 * there is a next one. A search reads on while listings fail the full check (`matchesSearch`).
 *
 * Always from the server: offline it fails instead of showing an empty page.
 */
export async function getListingsPage(
  filters: ListingFilters,
  { pageSize, cursor = null, maxReads = MAX_PAGE_READS }: ListingsPageOptions,
): Promise<ListingsPage> {
  const listings: Listing[] = []
  let after = cursor
  let readsLeft = maxReads
  // A search leaves some documents out, so it reads whole portions, not two or three at a time.
  // The rules refuse a query for more than MAX_LIST_READS, so a bigger page takes several.
  const portion = Math.min(
    MAX_LIST_READS,
    Math.max(pageSize + 1, filters.query === '' ? 0 : MARKETPLACE_PAGE_SIZE + 1),
  )

  try {
    const { base, from } = listingsQuery(filters)

    while (readsLeft > 0) {
      const size = Math.min(portion, readsLeft)
      const { docs } = await getDocsFromServer(
        after === null ? query(base, limit(size)) : query(base, from(after), limit(size)),
      )
      readsLeft -= size

      for (const item of docs) {
        const listing = docToListing(item.id, item.data())
        const matches = listing !== null && matchesSearch(listing, filters.query)
        if (matches && listings.length === pageSize) {
          return { listings, nextCursor: after }
        }
        if (matches) listings.push(listing)
        after = cursorOf(item)
      }
      if (docs.length < size) return { listings, nextCursor: null }
    }
    return { listings, nextCursor: after }
  } catch (error) {
    throw toListingError(error)
  }
}

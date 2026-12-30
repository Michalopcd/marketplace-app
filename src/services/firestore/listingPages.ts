import {
  collection,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import type { Listing, ListingFilters } from '../../types/listing'
import { toListingError } from '../../utils/listingErrors'
import { matchesSearch } from '../../utils/searchText'
import { getFirebaseDb } from './db'
import { docToListing, LISTINGS_COLLECTION } from './listings'
import { listingsQuerySpec } from './listingsQuery'

/** Where the next page starts. Only `getListingsPage` looks inside. */
export interface ListingsCursor {
  readonly after: QueryDocumentSnapshot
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
}

/** The most documents one page may read (the free plan has 50 000 reads a day). */
export const MAX_PAGE_READS = 100

/**
 * One page of available listings, filtered and sorted by Firestore (Issue #84), so the app does
 * not download the whole collection. It reads one listing more than the page, to know whether
 * there is a next one. A search reads on while listings fail the full check (`matchesSearch`).
 *
 * Always from the server: offline it fails instead of showing an empty page.
 */
export async function getListingsPage(
  filters: ListingFilters,
  { pageSize, cursor = null }: ListingsPageOptions,
): Promise<ListingsPage> {
  const spec = listingsQuerySpec(filters)
  const listings: Listing[] = []
  let after = cursor?.after ?? null
  let readsLeft = MAX_PAGE_READS

  try {
    const base = query(
      collection(getFirebaseDb(), LISTINGS_COLLECTION),
      ...spec.where.map(([field, op, value]) => where(field, op, value)),
      ...spec.orderBy.map(([field, direction]) => orderBy(field, direction)),
    )

    while (readsLeft > 0) {
      const size = Math.min(pageSize + 1, readsLeft)
      const { docs } = await getDocsFromServer(
        after === null ? query(base, limit(size)) : query(base, startAfter(after), limit(size)),
      )
      readsLeft -= size

      for (const item of docs) {
        const listing = docToListing(item.id, item.data())
        const matches = listing !== null && matchesSearch(listing, filters.query)
        if (matches && listings.length === pageSize) {
          return { listings, nextCursor: after && { after } }
        }
        if (matches) listings.push(listing)
        after = item
      }
      if (docs.length < size) return { listings, nextCursor: null }
    }
    return { listings, nextCursor: after && { after } }
  } catch (error) {
    throw toListingError(error)
  }
}

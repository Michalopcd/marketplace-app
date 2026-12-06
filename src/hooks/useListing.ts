import { useAppSelector } from '../redux/hooks'
import { selectListingById } from '../redux/slices/listingsSlice'
import type { Listing, ListingId } from '../types/listing'
import { useListingsRequest, type ListingsRequest } from './useListingsRequest'

export interface ListingDetails extends ListingsRequest {
  /** The listing, sold ones included (they stay reachable by link). */
  listing: Listing | null
  /** Listings are loaded, but none has this id – or there is no id at all. */
  isNotFound: boolean
}

/**
 * One listing for PRODUCT DETAILS (Issue #14). Uses the session's listings
 * (loaded on a direct visit too); Sprint 5 swaps this for a Firestore read.
 */
export function useListing(id: ListingId | undefined): ListingDetails {
  const request = useListingsRequest()
  const listing = useAppSelector((state) =>
    id === undefined ? null : selectListingById(state, id),
  )
  const isNotFound = id === undefined || (!request.isLoading && !request.error && listing === null)

  return { ...request, listing, isNotFound }
}

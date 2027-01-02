import type { Listing } from '../types/listing'
import { DEFAULT_LISTING_FILTERS } from '../utils/listingFilters'
import { useListingResults } from './useListingResults'
import type { ListingsRequest } from './useListingsRequest'

/** Four fill one row on desktop and two full rows on phones/tablets (2 → 4 columns). */
export const FEATURED_COUNT = 4

export interface FeaturedListings extends ListingsRequest {
  listings: readonly Listing[]
}

/** Newest available listings for the HOME "Świeżo dodane" section: only these are read, live. */
export function useFeaturedListings(): FeaturedListings {
  const { listings, isLoading, error, isStale, retry } = useListingResults(DEFAULT_LISTING_FILTERS, {
    firstCount: FEATURED_COUNT,
    wantedCount: FEATURED_COUNT,
  })
  return { listings: listings.slice(0, FEATURED_COUNT), isLoading, error, isStale, retry }
}

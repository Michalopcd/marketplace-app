import type { Listing } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { useListingFilters, type ListingFiltersControls } from './useListingFilters'
import { useListingResults, type ListingResultsView } from './useListingResults'
import { usePageParam } from './usePageParam'

/** One more than a page: tells whether there is a next one. */
const FIRST_COUNT = MARKETPLACE_PAGE_SIZE + 1

export interface MarketplaceListings
  extends Omit<ListingResultsView, 'hasMoreOnServer' | 'continueLoading'>, ListingFiltersControls {
  /** The loaded pages of available listings matching the URL filters, in the chosen order. */
  listings: Listing[]
  /** There are, or may be, more listings than shown. */
  hasMore: boolean
  /** Shows the next page (`?page=N+1`), or goes on after a pause or an error. */
  loadMore: () => void
  /** A search query or at least one filter is applied. */
  hasActiveCriteria: boolean
}

/**
 * Data for the MARKETPLACE page: URL filters, the pages in the URL and the results.
 * Sold listings are never shown (same as HOME).
 */
export function useMarketplaceListings(): MarketplaceListings {
  const filterControls = useListingFilters()
  const { filters, activeFilterCount } = filterControls
  const { page, showNextPage } = usePageParam()
  const wantedCount = page * MARKETPLACE_PAGE_SIZE
  const { listings, hasMoreOnServer, continueLoading, ...request } = useListingResults(filters, {
    firstCount: FIRST_COUNT,
    wantedCount,
  })
  const { isPaused, loadMoreError, isLoadingMore } = request

  const loadMore = () => {
    if (isLoadingMore) return
    continueLoading()
    // After a pause or an error this page is not complete yet, so the page number stays.
    if (!isPaused && loadMoreError === null) showNextPage()
  }

  return {
    ...request,
    ...filterControls,
    listings: listings.slice(0, wantedCount),
    hasMore: hasMoreOnServer || listings.length > wantedCount,
    loadMore,
    hasActiveCriteria: filters.query !== '' || activeFilterCount > 0,
  }
}

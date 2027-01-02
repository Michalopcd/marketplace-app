import { nanoid } from '@reduxjs/toolkit'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppDispatch, useAppSelector, useAppStore } from '../redux/hooks'
import {
  batchFailed,
  batchReceived,
  batchStarted,
  firstPageFailed,
  firstPageReceived,
  firstPageRequested,
  firstPageStopped,
  resultsContinued,
  selectKnownListings,
  selectResults,
} from '../redux/slices/listingResultsSlice'
import { LISTINGS_OFFLINE_ERROR } from '../redux/slices/listingsSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import { getListingsPage, subscribeToFirstListings } from '../services/listingsService'
import type { Listing, ListingFilters } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE, MAX_PAGE_READS } from '../utils/constants'
import { applyListingFilters } from '../utils/listingFilters'
import { parseListingFilters, serializeListingFilters } from '../utils/listingFiltersParams'
import type { ListingsRequest } from './useListingsRequest'

export interface ListingResultsOptions {
  /** Size of the live first page. */
  firstCount: number
  /** Further pages are downloaded until there are this many listings. */
  wantedCount: number
}

export interface ListingResultsView extends ListingsRequest {
  /** Available listings that match the filters, sorted; can be more than `wantedCount`. */
  listings: Listing[]
  /** The server may have more than `listings`. */
  hasMoreOnServer: boolean
  isLoadingMore: boolean
  /** Stopped at the reading limit with fewer than `wantedCount`; `continueLoading` goes on. */
  isPaused: boolean
  loadMoreError: string | null
  /** Goes on after a pause or an error of the next page. */
  continueLoading: () => void
}

/**
 * Listings matching `filters`, queried by Firestore page by page (Issue #84), so the app never
 * downloads the whole collection. The first page is live; later ones are read once. The results
 * are kept in the store per set of filters: an answer that comes after the filters changed lands
 * in its own results, never in the ones on the screen.
 */
export function useListingResults(
  filters: ListingFilters,
  { firstCount, wantedCount }: ListingResultsOptions,
): ListingResultsView {
  const dispatch = useAppDispatch()
  const store = useAppStore()
  const params = serializeListingFilters(filters).toString()
  const key = `${firstCount}|${params}`
  // The same object until the filters really change, whatever the caller passes.
  const stableFilters = useMemo(() => parseListingFilters(new URLSearchParams(params)), [params])
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const subscriptionId = nanoid()
    dispatch(firstPageRequested({ key, subscriptionId }))
    const unsubscribe = subscribeToFirstListings(
      stableFilters,
      firstCount,
      (page) => dispatch(firstPageReceived({ key, subscriptionId, sortBy: stableFilters.sortBy, ...page })),
      ({ message }) => dispatch(firstPageFailed({ key, subscriptionId, error: message })),
    )
    return () => {
      unsubscribe()
      dispatch(firstPageStopped({ key, subscriptionId }))
    }
  }, [dispatch, key, stableFilters, firstCount, attempt])

  const results = useAppSelector((state) => selectResults(state, key))
  const known = useAppSelector(selectKnownListings)
  const ids = results?.ids
  const listings = useMemo(() => {
    const available = (ids ?? []).flatMap((id) => known[id] ?? []).filter(({ isSold }) => !isSold)
    // The server has filtered them already; this drops one that was edited since, and sorts.
    return applyListingFilters(available, stableFilters)
  }, [ids, known, stableFilters])

  const missing = wantedCount - listings.length
  const cursor = results?.cursor ?? null
  const isDownloading = results !== undefined && results.batchId !== null
  const needsMore =
    results?.status === 'succeeded' && cursor !== null && missing > 0 && !results.isPaused && results.batchError === null
  const isFirstBatch = results?.hasBatches === false

  useEffect(() => {
    if (!needsMore || isDownloading) return
    const batchId = nanoid()
    dispatch(batchStarted({ key, batchId }))
    // Refused: another download started between the render and this effect.
    if (selectResults(store.getState(), key)?.batchId !== batchId) return

    const requested = Math.min(missing, MARKETPLACE_PAGE_SIZE)
    // The live first page counts towards the reading limit of the first search.
    const maxReads = isFirstBatch ? MAX_PAGE_READS - firstCount : MAX_PAGE_READS
    getListingsPage(stableFilters, { pageSize: requested, cursor, maxReads }).then(
      (page) => dispatch(batchReceived({ key, batchId, requested, ...page })),
      (error: Error) => dispatch(batchFailed({ key, batchId, error: error.message })),
    )
  }, [dispatch, store, key, stableFilters, cursor, needsMore, isDownloading, isFirstBatch, missing, firstCount])

  const retry = useCallback(() => {
    if (!reloadAfterFailedDownload()) setAttempt((current) => current + 1)
  }, [])
  const continueLoading = useCallback(() => {
    dispatch(resultsContinued(key))
  }, [dispatch, key])

  const isSettled = results?.status === 'succeeded'
  const isLoadingMore = isDownloading || needsMore
  const isFromCache = isSettled && results.isFromCache

  return {
    listings,
    // Nothing found on the live page of a search says nothing yet: the first download decides.
    isLoading: results === undefined || results.status === 'loading' || (isLoadingMore && isFirstBatch && listings.length === 0),
    // An empty cache says nothing about the catalogue: never shown as "no listings".
    error: results?.error ?? (isFromCache && listings.length === 0 ? LISTINGS_OFFLINE_ERROR : null),
    isStale: isFromCache && listings.length > 0,
    retry,
    hasMoreOnServer: cursor !== null,
    isLoadingMore,
    // With enough listings there is nothing to go on with: "load more" means the next page.
    isPaused: missing > 0 && (results?.isPaused ?? false),
    loadMoreError: missing > 0 ? (results?.batchError ?? null) : null,
    continueLoading,
  }
}

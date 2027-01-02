import { useEffect } from 'react'
import { PRODUCT_DETAILS } from '../components/product-details/productDetailsContent'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  favoritesSyncRetried,
  loadOlderFavorites,
  selectFavoriteIds,
  selectFavoritesStatus,
  selectHasOlderFavorites,
  selectIsLoadingOlderFavorites,
  selectOlderFavoritesError,
} from '../redux/slices/favoritesSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import type { ListingId } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { useListingsByIds, type ListingsByIds } from './useListingsByIds'
import { usePageParam } from './usePageParam'

export interface FavoriteListings extends ListingsByIds {
  /** Shows the next page (`?page=N+1`), or asks again after an error. */
  loadMore: () => void
}

const NO_IDS: ListingId[] = []

interface OlderIds {
  hasOlder: boolean
  isLoading: boolean
  error: string | null
  retry: () => void
}

/** The download of older ids looks to the page like one more step of loading the listings. */
function withOlder(loaded: ListingsByIds, older: OlderIds): ListingsByIds {
  const isEmpty = loaded.listings.length === 0
  return {
    ...loaded,
    hasMore: loaded.hasMore || older.hasOlder,
    isLoading: loaded.isLoading || (older.isLoading && isEmpty),
    isLoadingMore: loaded.isLoadingMore || (older.isLoading && !isEmpty),
    error: loaded.error ?? (isEmpty ? older.error : null),
    loadMoreError: loaded.loadMoreError ?? (isEmpty ? null : older.error),
    retry: older.error === null ? loaded.retry : older.retry,
  }
}

/**
 * The signed-in user's favorite listings for FAVORITES (Issue #59): the ids from
 * `useFavoritesSync` (#58) and the listings with these ids, 20 at a time (Issue #84). A favorite
 * whose listing is gone (deleted) is skipped; a sold one stays (its card shows "Sprzedane").
 * Both sources update live, so does this list. When the ids in the store run out, the next older
 * ones are downloaded first.
 */
export function useFavoriteListings(): FavoriteListings {
  const dispatch = useAppDispatch()
  const ids = useAppSelector(selectFavoriteIds)
  const status = useAppSelector(selectFavoritesStatus)
  const { page, showNextPage } = usePageParam()
  // Until the saved favorites are known, nothing is read.
  const wantedCount = page * MARKETPLACE_PAGE_SIZE
  const loaded = useListingsByIds(status === 'ready' ? ids : NO_IDS, wantedCount)

  const hasOlder = useAppSelector(selectHasOlderFavorites)
  const isLoadingOlder = useAppSelector(selectIsLoadingOlderFavorites)
  const olderError = useAppSelector(selectOlderFavoritesError)
  const isShort =
    status === 'ready' &&
    hasOlder &&
    !loaded.hasMore &&
    loaded.listings.length < wantedCount &&
    !loaded.isLoading &&
    !loaded.isLoadingMore &&
    (loaded.error ?? loaded.loadMoreError) === null
  const needsOlder = isShort && !isLoadingOlder && olderError === null
  useEffect(() => {
    if (needsOlder) void dispatch(loadOlderFavorites())
  }, [dispatch, needsOlder])

  const favorites = withOlder(loaded, {
    hasOlder,
    isLoading: isShort && olderError === null,
    error: isShort ? olderError : null,
    retry: () => {
      if (!reloadAfterFailedDownload()) void dispatch(loadOlderFavorites())
    },
  })
  const { isLoadingMore, loadMoreError, retry } = favorites

  const loadMore = () => {
    if (isLoadingMore) return
    if (loadMoreError !== null) retry()
    else showNextPage()
  }

  if (status === 'error') {
    return {
      ...favorites,
      error: PRODUCT_DETAILS.favoritesUnavailable,
      loadMore,
      retry: () => {
        if (!reloadAfterFailedDownload()) dispatch(favoritesSyncRetried())
      },
    }
  }

  return { ...favorites, isLoading: status !== 'ready' || favorites.isLoading, loadMore }
}

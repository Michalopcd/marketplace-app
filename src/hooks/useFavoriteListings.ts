import { useMemo } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  favoritesSyncRetried,
  selectFavoriteIds,
  selectFavoritesStatus,
} from '../redux/slices/favoritesSlice'
import { selectListings } from '../redux/slices/listingsSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import type { Listing } from '../types/listing'
import { PRODUCT_DETAILS } from '../components/product-details/productDetailsContent'
import { useListingsRequest } from './useListingsRequest'

export interface FavoriteListings {
  /** Favorite listings in their saved order (newest first); deleted ones are left out. */
  listings: Listing[]
  isLoading: boolean
  error: string | null
  isStale: boolean
  retry: () => void
}

/**
 * The signed-in user's favorite listings for FAVORITES (Issue #59): the ids
 * from `useFavoritesSync` (#58) joined with the app's listings listener (#54).
 * A favorite whose listing is gone (deleted) is skipped; a sold one stays (its
 * card shows "Sprzedane"). Both sources update live, so does this list.
 */
export function useFavoriteListings(): FavoriteListings {
  const dispatch = useAppDispatch()
  const ids = useAppSelector(selectFavoriteIds)
  const favoritesStatus = useAppSelector(selectFavoritesStatus)
  const allListings = useAppSelector(selectListings)
  const request = useListingsRequest()

  const listings = useMemo(() => {
    const byId = new Map(allListings.map((listing) => [listing.id, listing]))
    return ids.flatMap((id) => byId.get(id) ?? [])
  }, [ids, allListings])

  if (favoritesStatus === 'error') {
    return {
      listings: [],
      isLoading: false,
      error: PRODUCT_DETAILS.favoritesUnavailable,
      isStale: false,
      retry: () => {
        if (!reloadAfterFailedDownload()) dispatch(favoritesSyncRetried())
      },
    }
  }

  return {
    listings,
    // A missing listing means "deleted" only once both sources have arrived.
    isLoading: favoritesStatus !== 'ready' || request.isLoading,
    error: request.error,
    isStale: request.isStale,
    retry: request.retry,
  }
}

import { useCallback, useEffect } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  LISTINGS_OFFLINE_ERROR,
  listingsListenerNeeded,
  listingsRetryRequested,
  selectListings,
  selectListingsError,
  selectListingsIsFromCache,
  selectListingsStatus,
} from '../redux/slices/listingsSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'

export interface ListingsRequest {
  /** True until the first snapshot arrives (`idle` counts, so there is no flash of empty state). */
  isLoading: boolean
  error: string | null
  /**
   * Listings are shown from the local cache (no server connection): they may be
   * out of date and update by themselves once the connection is back.
   */
  isStale: boolean
  retry: () => void
}

/**
 * State of the app-wide listings listener (`useListingsSubscription`, in
 * RootLayout – Issue #54). Calling it marks the listener as needed, which starts
 * it on the first visit to FAVORITES (the only page that uses it since Issue #84). Safe to call from any number of
 * components; `retry` asks the listener to subscribe again.
 */
export function useListingsRequest(): ListingsRequest {
  const dispatch = useAppDispatch()
  const status = useAppSelector(selectListingsStatus)
  const error = useAppSelector(selectListingsError)
  const isFromCache = useAppSelector(selectListingsIsFromCache)
  const hasListings = useAppSelector((state) => selectListings(state).length > 0)

  const isSettled = status === 'succeeded'
  // An empty cache says nothing about the catalogue: never shown as "no listings".
  const isOfflineWithoutData = isSettled && isFromCache && !hasListings

  // This page shows listings: start the app's listener if it isn't running yet.
  useEffect(() => {
    dispatch(listingsListenerNeeded())
  }, [dispatch])

  const retry = useCallback(() => {
    if (!reloadAfterFailedDownload()) dispatch(listingsRetryRequested())
  }, [dispatch])

  return {
    isLoading: status === 'idle' || status === 'loading',
    error: status === 'failed' ? error : isOfflineWithoutData ? LISTINGS_OFFLINE_ERROR : null,
    isStale: isSettled && isFromCache && hasListings,
    retry,
  }
}

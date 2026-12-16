import { useCallback, useEffect, useState } from 'react'
import { useAppSelector } from '../redux/hooks'
import { selectListingById, selectListingsIsFromCache } from '../redux/slices/listingsSlice'
import { getListing } from '../services/listingsService'
import type { Listing, ListingId } from '../types/listing'
import { useListingsRequest, type ListingsRequest } from './useListingsRequest'

/** The answer of a direct read of one document, kept apart from the listener's list. */
interface DirectRead {
  id: ListingId
  listing: Listing | null
  error: string | null
}

export interface ListingDetails extends ListingsRequest {
  listing: Listing | null
  isNotFound: boolean
  /** A failed direct read of this one document (a network error, not a missing listing). */
  firestoreError: string | null
}

/**
 * One listing for PRODUCT DETAILS and EDIT LISTING, read from the listings
 * listener (Issue #54) – also on a direct visit, so a listing already in the
 * store is never read twice. The document is read on its own (`getListing`)
 * only when the listener could not answer for the server: its data came from
 * the local cache and the listing is not there.
 *
 * That read is kept in local state, not in the store: the listener replaces its
 * list with every snapshot, and a cached one without the listing must not turn
 * it into "not found". The read counts only while the listener answers from the
 * cache; once a server snapshot arrives, it decides (newer copy, or deleted).
 */
export function useListing(id: ListingId | undefined): ListingDetails {
  const request = useListingsRequest()
  const isFromCache = useAppSelector(selectListingsIsFromCache)

  const storedListing = useAppSelector((state) =>
    id === undefined ? null : selectListingById(state, id),
  )

  const [directRead, setDirectRead] = useState<DirectRead | null>(null)
  const [readAttempt, setReadAttempt] = useState(0)

  const needsDirectRead =
    id !== undefined &&
    storedListing === null &&
    !request.isLoading &&
    request.error === null &&
    isFromCache

  const hasDirectRead = directRead !== null && directRead.id === id

  useEffect(() => {
    if (!needsDirectRead || hasDirectRead) return

    // Dropped on unmount, on another id and on a retry: a late answer is ignored.
    let isCurrent = true
    getListing(id)
      .then((listing) => {
        if (isCurrent) setDirectRead({ id, listing, error: null })
      })
      .catch((err: Error) => {
        if (isCurrent) setDirectRead({ id, listing: null, error: err.message })
      })
    return () => {
      isCurrent = false
    }
  }, [needsDirectRead, hasDirectRead, id, readAttempt])

  // Only while the listener answers from the cache: a server snapshot decides.
  const directAnswer = hasDirectRead && isFromCache ? directRead : null

  const listing = storedListing ?? directAnswer?.listing ?? null
  const firestoreError = storedListing === null ? (directAnswer?.error ?? null) : null
  const isLoading = request.isLoading || (needsDirectRead && !hasDirectRead)

  // Missing only once the server said so: through the listener, or the direct read.
  const isNotFound =
    id === undefined ||
    (!isLoading &&
      request.error === null &&
      firestoreError === null &&
      listing === null &&
      (!isFromCache || directAnswer !== null))

  const { retry: retryRequest } = request
  const retry = useCallback(() => {
    setDirectRead(null)
    setReadAttempt((attempt) => attempt + 1)
    retryRequest()
  }, [retryRequest])

  return {
    ...request,
    isLoading,
    listing,
    isNotFound,
    firestoreError,
    retry,
  }
}

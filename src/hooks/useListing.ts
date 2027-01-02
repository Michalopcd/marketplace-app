import { useCallback, useEffect, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  listingRemoved,
  LISTINGS_OFFLINE_ERROR,
  listingUpserted,
  selectKnownListing,
} from '../redux/slices/listingResultsSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import { subscribeToListing } from '../services/listingsService'
import type { Listing, ListingId } from '../types/listing'
import { isValidId } from '../utils/requireId'
import type { ListingsRequest } from './useListingResults'

/** The last answer of the listener, with the request it belongs to. */
interface Answer {
  request: string
  exists: boolean
  fromCache: boolean
  error: string | null
}

export interface ListingDetails extends ListingsRequest {
  listing: Listing | null
  isNotFound: boolean
}

/**
 * One listing for PRODUCT DETAILS and EDIT LISTING, live (Issue #84): the page listens to this
 * document only. A listing opened from a list shows at once from the copy in the store.
 */
export function useListing(id: ListingId | undefined): ListingDetails {
  const dispatch = useAppDispatch()
  const [attempt, setAttempt] = useState(0)
  const [lastAnswer, setLastAnswer] = useState<Answer | null>(null)
  const validId = id !== undefined && isValidId(id) ? id : null
  const request = `${validId}|${attempt}`

  useEffect(() => {
    if (validId === null) return
    return subscribeToListing(
      validId,
      ({ listing, fromCache }) => {
        if (listing) dispatch(listingUpserted(listing))
        // An empty cache says nothing about the listing; the server does.
        else if (!fromCache) dispatch(listingRemoved(validId))
        setLastAnswer({ request, exists: listing !== null, fromCache, error: null })
      },
      (error) => setLastAnswer({ request, exists: false, fromCache: false, error: error.message }),
    )
  }, [dispatch, validId, request])

  const answer = lastAnswer?.request === request ? lastAnswer : null
  const known = useAppSelector((state) => (validId === null ? null : selectKnownListing(state, validId)))
  const listing = answer?.error ? null : known

  const retry = useCallback(() => {
    if (!reloadAfterFailedDownload()) setAttempt((current) => current + 1)
  }, [])

  const isOfflineWithoutData = answer !== null && answer.fromCache && listing === null
  const error = answer?.error ?? (isOfflineWithoutData ? LISTINGS_OFFLINE_ERROR : null)

  return {
    listing,
    isLoading: validId !== null && listing === null && answer === null,
    error,
    isStale: answer !== null && answer.fromCache && listing !== null,
    isNotFound: validId === null || (answer !== null && error === null && listing === null),
    retry,
  }
}

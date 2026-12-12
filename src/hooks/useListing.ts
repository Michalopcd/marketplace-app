import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import { listingUpserted, selectListingById } from '../redux/slices/listingsSlice'
import { getListing } from '../services/listingsService'
import { isFirestoreAvailable } from '../services/firebase'
import type { Listing, ListingId } from '../types/listing'
import { useListingsRequest, type ListingsRequest } from './useListingsRequest'

interface FetchResult {
  id: string
  error: string | null
}

export interface ListingDetails extends ListingsRequest {
  listing: Listing | null
  isNotFound: boolean
  firestoreError: string | null
}

export function useListing(id: ListingId | undefined): ListingDetails {
  const dispatch = useAppDispatch()
  const request = useListingsRequest()

  const listing = useAppSelector((state) =>
    id === undefined ? null : selectListingById(state, id),
  )

  const [fetchResult, setFetchResult] = useState<FetchResult | null>(null)
  const inflightRef = useRef<string | null>(null)

  useEffect(() => {
    if (
      id === undefined ||
      listing !== null ||
      request.isLoading ||
      request.error !== null ||
      fetchResult?.id === id ||
      inflightRef.current === id
    ) {
      return
    }

    inflightRef.current = id

    if (!isFirestoreAvailable()) {
      Promise.resolve().then(() => setFetchResult({ id, error: null }))
      return
    }

    getListing(id)
      .then((result) => {
        if (inflightRef.current !== id) return
        if (result) {
          dispatch(listingUpserted(result))
        }
        setFetchResult({ id, error: null })
      })
      .catch((err: Error) => {
        if (inflightRef.current !== id) return
        setFetchResult({ id, error: err.message })
      })
  }, [id, listing, request.isLoading, request.error, fetchResult, dispatch])

  const firestoreLoading =
    id !== undefined &&
    listing === null &&
    !request.isLoading &&
    request.error === null &&
    fetchResult?.id !== id

  const firestoreError = fetchResult !== null && fetchResult.id === id ? fetchResult.error : null

  const isLoading = request.isLoading || firestoreLoading

  const isNotFound =
    id === undefined ||
    (!isLoading && !request.error && !firestoreError && listing === null && fetchResult?.id === id)

  const retry = useCallback(() => {
    inflightRef.current = null
    setFetchResult(null)
    request.retry()
  }, [request])

  return {
    ...request,
    isLoading,
    listing,
    isNotFound,
    firestoreError,
    retry,
  }
}


import { useCallback, useRef, useState } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { listingRemoved } from '../redux/slices/listingsSlice'
import {
  deleteListing,
  ListingPartiallyDeletedError,
} from '../services/listingsService'
import type { Listing } from '../types/listing'

export interface UseDeleteListingResult {
  execute: (listing: Listing) => Promise<void>
  isLoading: boolean
  error: string | null
  reset: () => void
}

export function useDeleteListing(): UseDeleteListingResult {
  const dispatch = useAppDispatch()

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lockRef = useRef(false)

  const execute = useCallback(
    async (listing: Listing): Promise<void> => {
      if (lockRef.current) {
        throw new Error('Operacja już trwa.')
      }

      lockRef.current = true
      setIsLoading(true)
      setError(null)

      try {
        await deleteListing(listing)
        dispatch(listingRemoved(listing.id))
      } catch (err) {
        if (err instanceof ListingPartiallyDeletedError) {
          dispatch(listingRemoved(listing.id))
        }

        const message =
          err instanceof Error
            ? err.message
            : 'Coś poszło nie tak.'

        setError(message)
        throw err
      } finally {
        setIsLoading(false)
        lockRef.current = false
      }
    },
    [dispatch],
  )

  const reset = useCallback(() => {
    setError(null)
  }, [])

  return {
    execute,
    isLoading,
    error,
    reset,
  }
}

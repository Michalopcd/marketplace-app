import { useCallback, useRef, useState } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { listingRemoved } from '../redux/slices/listingResultsSlice'
import {
  deleteListing,
  ListingPartiallyDeletedError,
} from '../services/listingsService'
import type { Listing } from '../types/listing'
import { useMountedRef } from './useMountedRef'

export interface DeleteListingOutcome {
  /**
   * The document is gone, but some photos stayed in Storage. Still a success
   * for the user (section 4.3, D10): nobody can see the listing any more.
   * The details are logged by the service for the audit (#41).
   */
  filesLeft: boolean
}

export interface DeleteListingOptions {
  /**
   * Runs once the listing is deleted, before it leaves the store: the caller
   * navigates away here, so the page never flashes "Nie znaleziono".
   */
  onDeleted?: (outcome: DeleteListingOutcome) => void | Promise<void>
}

export interface UseDeleteListingResult {
  execute: (listing: Listing, options?: DeleteListingOptions) => Promise<DeleteListingOutcome>
  isLoading: boolean
  error: string | null
  reset: () => void
}

export function useDeleteListing(): UseDeleteListingResult {
  const dispatch = useAppDispatch()
  const mountedRef = useMountedRef()

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lockRef = useRef(false)

  const execute = useCallback(
    async (listing: Listing, options: DeleteListingOptions = {}): Promise<DeleteListingOutcome> => {
      if (lockRef.current) {
        throw new Error('Operacja już trwa.')
      }

      lockRef.current = true
      setIsLoading(true)
      setError(null)

      let outcome: DeleteListingOutcome

      try {
        await deleteListing(listing)
        outcome = { filesLeft: false }
      } catch (err) {
        if (err instanceof ListingPartiallyDeletedError) {
          // The document was deleted: never tell the user it wasn't.
          outcome = { filesLeft: true }
        } else {
          lockRef.current = false
          if (mountedRef.current) {
            setIsLoading(false)
            setError(err instanceof Error ? err.message : 'Coś poszło nie tak.')
          }
          throw err
        }
      }

      try {
        await options.onDeleted?.(outcome)
      } finally {
        dispatch(listingRemoved(listing.id))
        lockRef.current = false
        if (mountedRef.current) {
          setIsLoading(false)
        }
      }

      return outcome
    },
    [dispatch, mountedRef],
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

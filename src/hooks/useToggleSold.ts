import { useCallback, useRef, useState } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { listingSoldChanged } from '../redux/slices/listingResultsSlice'
import { setListingSold } from '../services/listingsService'
import type { Listing } from '../types/listing'
import { useMountedRef } from './useMountedRef'

export interface UseToggleSoldResult {
  execute: (listing: Listing) => Promise<void>
  isLoading: boolean
  error: string | null
  reset: () => void
}

export function useToggleSold(): UseToggleSoldResult {
  const dispatch = useAppDispatch()
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lockRef = useRef(false)
  const mountedRef = useMountedRef()

  const execute = useCallback(
    async (listing: Listing): Promise<void> => {
      if (lockRef.current) {
        throw new Error('Operacja już trwa.')
      }

      lockRef.current = true
      setIsLoading(true)
      setError(null)

      const newIsSold = !listing.isSold

      try {
        await setListingSold(listing.id, newIsSold)
        // Only the status: `listing` may be older than the store by now.
        dispatch(
          listingSoldChanged({
            id: listing.id,
            isSold: newIsSold,
            updatedAt: new Date().toISOString(),
          }),
        )
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Coś poszło nie tak.'
        if (mountedRef.current) setError(message)
        throw err
      } finally {
        if (mountedRef.current) setIsLoading(false)
        lockRef.current = false
      }
    },
    [dispatch, mountedRef],
  )

  const reset = useCallback(() => {
    setError(null)
  }, [])

  return { execute, isLoading, error, reset }
}

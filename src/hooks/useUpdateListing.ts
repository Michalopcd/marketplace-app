import { useCallback, useRef, useState } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { listingUpserted } from '../redux/slices/listingResultsSlice'
import {
  updateListing,
  type CreateListingInput,
  type ImageChanges,
} from '../services/listingsService'
import type { Listing } from '../types/listing'
import { useMountedRef } from './useMountedRef'

export interface UseUpdateListingResult {
  execute: (
    id: string,
    input: Omit<CreateListingInput, 'userId'>,
    imageChanges: ImageChanges,
  ) => Promise<Listing>
  isLoading: boolean
  progress: number
  error: string | null
  reset: () => void
}

export function useUpdateListing(): UseUpdateListingResult {
  const dispatch = useAppDispatch()
  const [isLoading, setIsLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const lockRef = useRef(false)
  const mountedRef = useMountedRef()

  const execute = useCallback(
    async (
      id: string,
      input: Omit<CreateListingInput, 'userId'>,
      imageChanges: ImageChanges,
    ): Promise<Listing> => {
      if (lockRef.current) {
        throw new Error('Operacja już trwa.')
      }

      lockRef.current = true
      setIsLoading(true)
      setProgress(0)
      setError(null)

      try {
        const listing = await updateListing(id, input, imageChanges, (percent) => {
          if (mountedRef.current) setProgress(percent)
        })
        dispatch(listingUpserted(listing))
        return listing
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
    setProgress(0)
  }, [])

  return { execute, isLoading, progress, error, reset }
}

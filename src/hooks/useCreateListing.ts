import { useCallback, useRef, useState } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { listingUpserted } from '../redux/slices/listingsSlice'
import {
  createListing,
  type CreateListingInput,
  type ImageToUpload,
} from '../services/listingsService'
import type { Listing } from '../types/listing'

export interface UseCreateListingResult {
  execute: (
    input: CreateListingInput,
    images: ImageToUpload[],
  ) => Promise<Listing>
  isLoading: boolean
  progress: number
  error: string | null
  reset: () => void
}

export function useCreateListing(): UseCreateListingResult {
  const dispatch = useAppDispatch()
  const [isLoading, setIsLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const lockRef = useRef(false)

  const execute = useCallback(
    async (input: CreateListingInput, images: ImageToUpload[]): Promise<Listing> => {
      if (lockRef.current) {
        throw new Error('Operacja już trwa.')
      }

      lockRef.current = true
      setIsLoading(true)
      setProgress(0)
      setError(null)

      try {
        const listing = await createListing(input, images, setProgress)
        dispatch(listingUpserted(listing))
        return listing
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Coś poszło nie tak.'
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
    setProgress(0)
  }, [])

  return { execute, isLoading, progress, error, reset }
}

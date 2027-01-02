import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { listingUpserted } from '../redux/slices/listingResultsSlice'
import { isFirestoreAvailable } from '../services/firebase'
import {
  createListing,
  isListingCreationCancelled,
  type CreateListingInput,
  type ImageToUpload,
} from '../services/listingsService'
import type { Listing } from '../types/listing'

/** `uploading` can still be cancelled; `saving` (the Firestore write) cannot. */
export type CreateListingStage = 'idle' | 'uploading' | 'saving'

export interface UseCreateListingResult {
  /**
   * Publishes the listing. Resolves with the new listing, or with `null` when
   * publishing was cancelled (see `cancelNotice`). Rejects on any other error.
   */
  execute: (
    input: CreateListingInput,
    images: ImageToUpload[],
  ) => Promise<Listing | null>
  /** Cancels a running publish while images upload; uploaded files are removed. */
  cancel: () => void
  /** False without a usable Firebase configuration (e.g. plain `npm run dev`): nothing can be saved. */
  isAvailable: boolean
  isLoading: boolean
  stage: CreateListingStage
  /** True from `cancel()` until the uploaded files have been cleaned up. */
  isCancelling: boolean
  progress: number
  error: string | null
  /** Set after a cancelled publish; not an error. */
  cancelNotice: { message: string; cleanupFailed: boolean } | null
  reset: () => void
}

export function useCreateListing(): UseCreateListingResult {
  const dispatch = useAppDispatch()
  const [isLoading, setIsLoading] = useState(false)
  const [stage, setStage] = useState<CreateListingStage>('idle')
  const [isCancelling, setIsCancelling] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [cancelNotice, setCancelNotice] = useState<UseCreateListingResult['cancelNotice']>(null)
  const lockRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  // Mirrors `stage === 'saving'` without waiting for a re-render, so a late
  // cancel click cannot claim to cancel a save that already started.
  const savingRef = useRef(false)

  // Leaving the page mid-upload cancels it, so its files are cleaned up (plan 4.3, step 5).
  useEffect(() => () => abortRef.current?.abort(), [])

  const execute = useCallback(
    async (input: CreateListingInput, images: ImageToUpload[]): Promise<Listing | null> => {
      if (lockRef.current) {
        throw new Error('Operacja już trwa.')
      }

      lockRef.current = true
      const controller = new AbortController()
      abortRef.current = controller
      savingRef.current = false

      setIsLoading(true)
      setStage('uploading')
      setIsCancelling(false)
      setProgress(0)
      setError(null)
      setCancelNotice(null)

      try {
        const listing = await createListing(input, images, setProgress, {
          signal: controller.signal,
          onSaving: () => {
            savingRef.current = true
            setStage('saving')
          },
        })
        dispatch(listingUpserted(listing))
        return listing
      } catch (err) {
        if (isListingCreationCancelled(err)) {
          setProgress(0)
          setCancelNotice({ message: err.message, cleanupFailed: err.cleanupFailed })
          return null
        }

        const message = err instanceof Error ? err.message : 'Coś poszło nie tak.'
        setError(message)
        throw err
      } finally {
        abortRef.current = null
        savingRef.current = false
        setIsLoading(false)
        setStage('idle')
        setIsCancelling(false)
        lockRef.current = false
      }
    },
    [dispatch],
  )

  const cancel = useCallback(() => {
    const controller = abortRef.current
    if (!controller || controller.signal.aborted || savingRef.current) return

    setIsCancelling(true)
    controller.abort()
  }, [])

  const reset = useCallback(() => {
    setError(null)
    setProgress(0)
    setCancelNotice(null)
  }, [])

  return {
    execute,
    cancel,
    isAvailable: isFirestoreAvailable(),
    isLoading,
    stage,
    isCancelling,
    progress,
    error,
    cancelNotice,
    reset,
  }
}

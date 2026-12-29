import { useCallback, useEffect, useState } from 'react'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import { subscribeToUserListings } from '../services/listingsService'
import type { Listing } from '../types/listing'
import type { UserId } from '../types/user'

export const MY_LISTINGS_ERROR = 'Nie udało się wczytać Twoich ogłoszeń.'

export interface MyListings {
  /** Newest first; empty while loading and after an error (never stale data shown as current). */
  listings: Listing[]
  isLoading: boolean
  error: string | null
  /** The last snapshot came from the local cache only. */
  isStale: boolean
  retry: () => void
}

interface Snapshot {
  key: string
  listings: Listing[]
  isStale: boolean
  error: string | null
}

const newestFirst = (a: Listing, b: Listing) => b.createdAt.localeCompare(a.createdAt)

/**
 * "Moje ogłoszenia" on the PROFILE page (Issue #57): a live Firestore listener on
 * the user's own listings (`subscribeToUserListings`, Issue #54), so new, edited,
 * sold and deleted listings show without a reload. Local state, not Redux: only
 * this page needs it. Every subscription has its own key, so whatever a stopped
 * listener still delivers (StrictMode, retry, another user) is ignored.
 */
export function useMyListings(uid: UserId): MyListings {
  const [attempt, setAttempt] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const key = `${uid}:${attempt}`

  useEffect(() => {
    let isCurrent = true
    const deliver = (next: Omit<Snapshot, 'key'>) => {
      if (isCurrent) setSnapshot({ key, ...next })
    }

    let unsubscribe = () => {}
    try {
      unsubscribe = subscribeToUserListings(
        uid,
        ({ listings, fromCache }) => deliver({ listings: [...listings].sort(newestFirst), isStale: fromCache, error: null }),
        (error) => deliver({ listings: [], isStale: false, error: error.message || MY_LISTINGS_ERROR }),
      )
    } catch {
      // An invalid id throws synchronously: report it like a listener error.
      queueMicrotask(() => deliver({ listings: [], isStale: false, error: MY_LISTINGS_ERROR }))
    }

    return () => {
      isCurrent = false
      unsubscribe()
    }
  }, [uid, key])

  const retry = useCallback(() => {
    if (!reloadAfterFailedDownload()) setAttempt((n) => n + 1)
  }, [])

  if (snapshot?.key !== key) return { listings: [], isLoading: true, error: null, isStale: false, retry }
  return { listings: snapshot.listings, isLoading: false, error: snapshot.error, isStale: snapshot.isStale, retry }
}

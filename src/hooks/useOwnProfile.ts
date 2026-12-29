import { useCallback, useEffect, useState } from 'react'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import { getPublicUser } from '../services/usersService'
import type { PublicUser, UserId } from '../types/user'

export const OWN_PROFILE_ERROR = 'Nie udało się wczytać profilu.'

export interface OwnProfile {
  /** `null` while loading and on error; a missing document is reported as an error (#71). */
  profile: PublicUser | null
  isLoading: boolean
  error: string | null
  retry: () => void
}

interface Result {
  key: string
  profile: PublicUser | null
  error: string | null
}

/**
 * The signed-in user's public profile on the PROFILE page (Issue #57, D6): read
 * once on every visit (also after coming back from EDIT PROFILE), not live.
 * The answer is stored with the request it belongs to, so a late answer for a
 * previous user or attempt is never shown.
 */
export function useOwnProfile(uid: UserId | null): OwnProfile {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const key = `${uid}:${attempt}`

  useEffect(() => {
    if (uid === null) return
    let isCurrent = true

    getPublicUser(uid).then(
      (profile) => {
        // Issue #71: callers read only once the session check said "ready", so no
        // document here is a failed read – shown with a retry, never as an empty card.
        if (isCurrent) setResult({ key, profile, error: profile ? null : OWN_PROFILE_ERROR })
      },
      () => {
        if (isCurrent) setResult({ key, profile: null, error: OWN_PROFILE_ERROR })
      },
    )

    return () => {
      isCurrent = false
    }
  }, [uid, key])

  const retry = useCallback(() => {
    if (!reloadAfterFailedDownload()) setAttempt((n) => n + 1)
  }, [])

  if (uid === null) return { profile: null, isLoading: false, error: null, retry }
  if (result?.key !== key) return { profile: null, isLoading: true, error: null, retry }
  return { profile: result.profile, isLoading: false, error: result.error, retry }
}

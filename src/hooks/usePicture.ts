import { useEffect, useState } from 'react'
import { holdPicture } from '../services/pictureService'
import { storedPicturePath } from '../utils/storedPicture'

export interface Picture {
  /** For `<img src>`; `null` while loading, without a picture and when it cannot be read. */
  url: string | null
  isLoading: boolean
}

/**
 * A picture for `<img>` (Issue #84): one kept in Firestore is read and its `blob:` address is
 * released on leave; any other address is returned as it is. The answer is stored with the
 * address it belongs to, so a late one for a previous picture is never shown.
 */
export function usePicture(src: string | null | undefined): Picture {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; url: string | null } | null>(null)
  const storedSrc = src && storedPicturePath(src) ? src : null
  const key = `${attempt}:${storedSrc}`

  useEffect(() => {
    if (!storedSrc) return
    let isCurrent = true
    const picture = holdPicture(storedSrc)
    const retry = () => setAttempt((n) => n + 1)

    picture.url.then(
      (url) => {
        if (isCurrent) setResult({ key, url })
      },
      () => {
        if (!isCurrent) return
        setResult({ key, url: null })
        window.addEventListener('online', retry, { once: true })
      },
    )

    return () => {
      isCurrent = false
      window.removeEventListener('online', retry)
      picture.release()
    }
  }, [storedSrc, key])

  if (!storedSrc) return { url: src ?? null, isLoading: false }
  if (result?.key !== key) return { url: null, isLoading: true }
  return { url: result.url, isLoading: false }
}

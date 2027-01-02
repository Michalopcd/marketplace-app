import { LISTING_ERROR_MESSAGES, ListingError } from '../utils/listingErrors'
import { currentUserId, isFirestoreAvailable } from './firebase'

/**
 * Downloads the Firestore code when it is first needed (Issue #84): it is about half of the
 * app's JavaScript, and the first render does not use it. `listingsService`,
 * `favoritesService` and `usersService` keep their functions and call it through here.
 */
type FirestoreCode = typeof import('./firestore')

let code: Promise<FirestoreCode> | null = null
let hasDownloadFailed = false

/** How long a download cut by leaving the page waits before it counts as failed. */
const LEAVING_GRACE_MS = 10_000

async function download(): Promise<FirestoreCode> {
  // Listens only during the download; Node (integration tests) has no page to leave.
  let isLeaving = false
  const onLeave = () => {
    isLeaving = true
  }
  globalThis.addEventListener?.('beforeunload', onLeave)

  try {
    const loaded = await import('./firestore')
    hasDownloadFailed = false
    return loaded
  } catch (error) {
    // Firefox and Safari cut the download when the user leaves, and this page stays visible
    // until the next one answers: an error now would be false. If the user stays, it is shown.
    if (isLeaving) await new Promise((resolve) => setTimeout(resolve, LEAVING_GRACE_MS))
    // The next call tries again.
    code = null
    hasDownloadFailed = true
    console.error('Nie udało się pobrać modułu Firestore:', error)
    throw new ListingError(
      'Nie udało się pobrać części aplikacji. Sprawdź połączenie i spróbuj ponownie.',
      'module-load-failed',
    )
  } finally {
    globalThis.removeEventListener?.('beforeunload', onLeave)
  }
}

/** The Firestore code, for reading; one download however many callers wait for it. */
export async function loadFirestore(): Promise<FirestoreCode> {
  // Nothing to connect to (e.g. plain `npm run dev`): the auth listener logs the reason.
  if (!isFirestoreAvailable()) throw new ListingError(LISTING_ERROR_MESSAGES.unknown, 'unknown')
  code ??= download()
  return code
}

/**
 * The Firestore code, for writing. Refuses when the user signed out or changed the account
 * during the download: the write was meant for the previous session. Pass `uid` when work done
 * before this call (e.g. compressing a photo) belongs to that account. The Security Rules
 * check the owner too.
 */
export async function loadFirestoreForWrite(uid = currentUserId()): Promise<FirestoreCode> {
  const loaded = await loadFirestore()
  if (currentUserId() !== uid) {
    throw new ListingError('Sesja zmieniła się w trakcie operacji. Spróbuj ponownie.', 'session-changed')
  }
  return loaded
}

/**
 * Starts a Firestore listener once the code is there. The returned function works at any
 * moment: before the download ends, the listener is never started and nothing is reported.
 */
export function subscribeWhenLoaded(
  start: (firestore: FirestoreCode) => () => void,
  onError: (error: ListingError) => void,
): () => void {
  let isActive = true
  let stop: (() => void) | null = null

  loadFirestore().then(
    (firestore) => {
      if (isActive) stop = start(firestore)
    },
    (error: ListingError) => {
      if (isActive) onError(error)
    },
  )

  return () => {
    isActive = false
    stop?.()
    stop = null
  }
}

/** Downloads the code ahead of time; a failure is reported by the call that needs it. */
export function preloadFirestore(): void {
  loadFirestore().catch(() => {})
}

/**
 * For "Spróbuj ponownie" after a failed read. Safari remembers a failed download, so there only
 * a reload can fetch the code again (as in RouteError). Returns true when the page is being
 * reloaded; offline it is not, because the browser would show its own error page.
 */
export function reloadAfterFailedDownload(): boolean {
  if (!hasDownloadFailed || !navigator.onLine) return false
  window.location.reload()
  return true
}

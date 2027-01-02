import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  where,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore'
import type { ListingId } from '../../types/listing'
import type { UserId } from '../../types/user'
import { FAVORITES_WINDOW, MARKETPLACE_PAGE_SIZE, MAX_FAVORITES } from '../../utils/constants'
import { isPermissionDenied, toListingError } from '../../utils/listingErrors'
import { getFirebaseDb } from './db'

/**
 * Favorite listings of a signed-in user (Issue #58):
 * `/users/{uid}/favorites/{listingId}` with only `createdAt` (server time), so
 * the listing's data is never copied. Errors carry Polish messages (never the
 * raw Firebase text), as in listingsService.
 */

/** The last favorite already read: the next page starts after it. Plain data, kept in Redux. */
export interface FavoritesCursor {
  id: ListingId
  createdAt: { seconds: number; nanoseconds: number }
}

export interface FavoritesPage {
  /** Newest first (D5). */
  ids: ListingId[]
  /** Continues after `ids`; missing when there are no older favorites. */
  cursor?: FavoritesCursor
}

/** The newest favorites, at most FAVORITES_WINDOW. */
export interface FavoritesSnapshot extends FavoritesPage {
  /** Read from the local cache (offline or not confirmed by the server yet). */
  fromCache: boolean
}

export type FavoritesSnapshotHandler = (snapshot: FavoritesSnapshot) => void
export type FavoritesErrorHandler = (error: Error) => void

function requireId(value: string, field: string): void {
  if (!value.trim()) throw new Error(`Brak identyfikatora: ${field}.`)
}

const favoritesOf = (uid: UserId) => collection(getFirebaseDb(), 'users', uid, 'favorites')
/** The window and one more; the rules refuse a list without a limit (Issue #84). */
const newestFirst = (uid: UserId) => query(favoritesOf(uid), orderBy('createdAt', 'desc'), limit(MAX_FAVORITES))

/** The ids of a query that asked for one more than `size`. */
function toPage(docs: QueryDocumentSnapshot[], size: number): FavoritesPage {
  const ids = docs.slice(0, size).map((item) => item.id)
  if (docs.length <= size) return { ids }
  const last = docs[size - 1]
  const { seconds, nanoseconds } = last.get('createdAt', { serverTimestamps: 'estimate' }) as Timestamp
  return { ids, cursor: { id: last.id, createdAt: { seconds, nanoseconds } } }
}

/** Adds a favorite. Adding one that already exists (e.g. from another device) is a success. */
export async function addFavorite(uid: UserId, listingId: ListingId): Promise<void> {
  requireId(uid, 'użytkownik')
  requireId(listingId, 'ogłoszenie')
  // Built inside `try`: without Firestore the caller gets a Polish message too.
  let ref: ReturnType<typeof doc> | null = null
  try {
    ref = doc(favoritesOf(uid), listingId)
    await setDoc(ref, { createdAt: serverTimestamp() })
  } catch (error) {
    // The rules allow no update, so writing an existing favorite again is refused.
    if (ref && isPermissionDenied(error) && (await existsSafely(ref))) return
    throw toListingError(error)
  }
}

async function existsSafely(ref: Parameters<typeof getDoc>[0]): Promise<boolean> {
  try {
    return (await getDoc(ref)).exists()
  } catch {
    return false
  }
}

/** Removes a favorite (removing a missing one is a success too). */
export async function removeFavorite(uid: UserId, listingId: ListingId): Promise<void> {
  requireId(uid, 'użytkownik')
  requireId(listingId, 'ogłoszenie')

  try {
    await deleteDoc(doc(favoritesOf(uid), listingId))
  } catch (error) {
    throw toListingError(error)
  }
}

/** One read of the newest favorite ids, at most FAVORITES_WINDOW. */
export async function getFavorites(uid: UserId): Promise<ListingId[]> {
  requireId(uid, 'użytkownik')

  try {
    return toPage((await getDocs(newestFirst(uid))).docs, FAVORITES_WINDOW).ids
  } catch (error) {
    throw toListingError(error)
  }
}

/** The next favorite ids after `cursor`, a page at a time (Issue #84). */
export async function getOlderFavorites(
  uid: UserId,
  { id, createdAt: { seconds, nanoseconds } }: FavoritesCursor,
): Promise<FavoritesPage> {
  try {
    const older = query(
      favoritesOf(uid),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(new Timestamp(seconds, nanoseconds), id),
      limit(MARKETPLACE_PAGE_SIZE + 1),
    )
    return toPage((await getDocsFromServer(older)).docs, MARKETPLACE_PAGE_SIZE)
  } catch (error) {
    throw toListingError(error)
  }
}

/** The most values of one `in` filter. */
const MAX_IN_VALUES = 30

/** Which of these listings are favorites; only those that are cost a read (Issue #84). */
export async function findFavorites(uid: UserId, listingIds: readonly ListingId[]): Promise<ListingId[]> {
  const groups: ListingId[][] = []
  for (let i = 0; i < listingIds.length; i += MAX_IN_VALUES) groups.push(listingIds.slice(i, i + MAX_IN_VALUES))

  try {
    // From the server: without a connection the local cache would say "not a favorite".
    const answers = await Promise.all(
      groups.map((group) =>
        getDocsFromServer(query(favoritesOf(uid), where(documentId(), 'in', group), limit(group.length))),
      ),
    )
    return answers.flatMap(({ docs }) => docs.map((item) => item.id))
  } catch (error) {
    throw toListingError(error)
  }
}

/** Live newest favorite ids of one user; the returned function stops listening. */
export function subscribeToFavorites(
  uid: UserId,
  onNext: FavoritesSnapshotHandler,
  onError: FavoritesErrorHandler,
): Unsubscribe {
  let favoritesQuery: ReturnType<typeof newestFirst>
  try {
    requireId(uid, 'użytkownik')
    favoritesQuery = newestFirst(uid)
  } catch (error) {
    // No Firestore (e.g. no emulator): reported like a listener error, but never
    // synchronously and never after unsubscribing (as listenToListings).
    let active = true
    queueMicrotask(() => {
      if (active) onError(toListingError(error))
    })
    return () => {
      active = false
    }
  }

  return onSnapshot(
    favoritesQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      onNext({ ...toPage(snapshot.docs, FAVORITES_WINDOW), fromCache: snapshot.metadata.fromCache })
    },
    (error) => onError(toListingError(error)),
  )
}

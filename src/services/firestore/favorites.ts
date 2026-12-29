import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore'
import type { ListingId } from '../../types/listing'
import type { UserId } from '../../types/user'
import { isPermissionDenied, toListingError } from '../../utils/listingErrors'
import { getFirebaseDb } from './db'

/**
 * Favorite listings of a signed-in user (Issue #58):
 * `/users/{uid}/favorites/{listingId}` with only `createdAt` (server time), so
 * the listing's data is never copied. Errors carry Polish messages (never the
 * raw Firebase text), as in listingsService.
 */

export interface FavoritesSnapshot {
  /** Newest first (D5). */
  ids: ListingId[]
  /** Read from the local cache (offline or not confirmed by the server yet). */
  fromCache: boolean
}

export type FavoritesSnapshotHandler = (snapshot: FavoritesSnapshot) => void
export type FavoritesErrorHandler = (error: Error) => void

function requireId(value: string, field: string): void {
  if (!value.trim()) throw new Error(`Brak identyfikatora: ${field}.`)
}

const favoritesOf = (uid: UserId) => collection(getFirebaseDb(), 'users', uid, 'favorites')
const newestFirst = (uid: UserId) => query(favoritesOf(uid), orderBy('createdAt', 'desc'))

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

/** One read of the favorite ids, newest first. */
export async function getFavorites(uid: UserId): Promise<ListingId[]> {
  requireId(uid, 'użytkownik')

  try {
    const snapshot = await getDocs(newestFirst(uid))
    return snapshot.docs.map((item) => item.id)
  } catch (error) {
    throw toListingError(error)
  }
}

/** Live favorite ids of one user, newest first; the returned function stops listening. */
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
      onNext({ ids: snapshot.docs.map((item) => item.id), fromCache: snapshot.metadata.fromCache })
    },
    (error) => onError(toListingError(error)),
  )
}

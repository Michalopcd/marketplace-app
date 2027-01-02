import type { ListingId } from '../types/listing'
import type { UserId } from '../types/user'
import type {
  FavoritesCursor,
  FavoritesErrorHandler,
  FavoritesPage,
  FavoritesSnapshotHandler,
} from './firestore/favorites'
import { loadFirestore, loadFirestoreForWrite, subscribeWhenLoaded } from './firestoreLoader'

/**
 * Favorites for the rest of the app. The Firestore code itself is in `firestore/favorites.ts`
 * and is downloaded on first use (Issue #84); see there for what each function does.
 */
export type {
  FavoritesCursor,
  FavoritesErrorHandler,
  FavoritesPage,
  FavoritesSnapshot,
  FavoritesSnapshotHandler,
} from './firestore/favorites'

export async function addFavorite(uid: UserId, listingId: ListingId): Promise<void> {
  return (await loadFirestoreForWrite()).favorites.addFavorite(uid, listingId)
}

export async function removeFavorite(uid: UserId, listingId: ListingId): Promise<void> {
  return (await loadFirestoreForWrite()).favorites.removeFavorite(uid, listingId)
}

export async function getFavorites(uid: UserId): Promise<ListingId[]> {
  return (await loadFirestore()).favorites.getFavorites(uid)
}

export async function getOlderFavorites(uid: UserId, cursor: FavoritesCursor): Promise<FavoritesPage> {
  return (await loadFirestore()).favorites.getOlderFavorites(uid, cursor)
}

export async function findFavorites(uid: UserId, listingIds: readonly ListingId[]): Promise<ListingId[]> {
  return (await loadFirestore()).favorites.findFavorites(uid, listingIds)
}

/** Live favorite ids of one user; the returned function stops it, also while the code downloads. */
export function subscribeToFavorites(
  uid: UserId,
  onNext: FavoritesSnapshotHandler,
  onError: FavoritesErrorHandler,
): () => void {
  return subscribeWhenLoaded(
    ({ favorites }) => favorites.subscribeToFavorites(uid, onNext, onError),
    onError,
  )
}

import type { Listing, ListingFilters } from '../types/listing'
import { ListingCreationCancelledError } from '../utils/listingErrors'
import { requireId } from '../utils/requireId'
import type {
  CreateListingInput,
  CreateListingOptions,
  ImageChanges,
  ImageToUpload,
  ListingsErrorHandler,
  ListingsSnapshotHandler,
} from './firestore/listings'
import type { ListingsPage, ListingsPageOptions } from './firestore/listingPages'
import { loadFirestore, loadFirestoreForWrite, subscribeWhenLoaded } from './firestoreLoader'

/**
 * Listings for the rest of the app. The Firestore code itself is in `firestore/listings.ts`
 * and is downloaded on first use (Issue #84); see there for what each function does.
 */
export type { ListingsCursor, ListingsPage, ListingsPageOptions } from './firestore/listingPages'
export type {
  CreateListingInput,
  CreateListingOptions,
  ImageChanges,
  ImageSlot,
  ImageToUpload,
  ListingsErrorHandler,
  ListingsSnapshot,
  ListingsSnapshotHandler,
} from './firestore/listings'
export {
  isListingCreationCancelled,
  ListingCreationCancelledError,
  ListingPartiallyDeletedError,
} from '../utils/listingErrors'

export async function getListing(id: string): Promise<Listing | null> {
  return (await loadFirestore()).listings.getListing(id)
}

export async function getUserListings(userId: string): Promise<Listing[]> {
  return (await loadFirestore()).listings.getUserListings(userId)
}

/** One page of available listings, filtered and sorted by Firestore (Issue #84). */
export async function getListingsPage(
  filters: ListingFilters,
  options: ListingsPageOptions,
): Promise<ListingsPage> {
  return (await loadFirestore()).listingPages.getListingsPage(filters, options)
}

/** Listens to all listings; the returned function stops it, also while the code downloads. */
export function subscribeToListings(
  onNext: ListingsSnapshotHandler,
  onError: ListingsErrorHandler,
): () => void {
  return subscribeWhenLoaded(({ listings }) => listings.subscribeToListings(onNext, onError), onError)
}

/**
 * Listens to one user's listings; the returned function stops it, also while the code downloads.
 *
 * @throws Error synchronously when `userId` is not a valid id.
 */
export function subscribeToUserListings(
  userId: string,
  onNext: ListingsSnapshotHandler,
  onError: ListingsErrorHandler,
): () => void {
  requireId(userId, 'użytkownik')
  return subscribeWhenLoaded(
    ({ listings }) => listings.subscribeToUserListings(userId, onNext, onError),
    onError,
  )
}

/** @throws ListingCreationCancelledError when `options.signal` aborts before the save. */
export async function createListing(
  input: CreateListingInput,
  images: ImageToUpload[],
  onProgress?: (overallPercent: number) => void,
  options: CreateListingOptions = {},
): Promise<Listing> {
  let firestore
  try {
    firestore = await loadFirestoreForWrite()
  } catch (error) {
    if (options.signal?.aborted) throw new ListingCreationCancelledError(false, error)
    throw error
  }
  return firestore.listings.createListing(input, images, onProgress, options)
}

export async function updateListing(
  id: string,
  input: Omit<CreateListingInput, 'userId'>,
  imageChanges: ImageChanges,
  onProgress?: (overallPercent: number) => void,
): Promise<Listing> {
  return (await loadFirestoreForWrite()).listings.updateListing(id, input, imageChanges, onProgress)
}

export async function setListingSold(id: string, isSold: boolean): Promise<void> {
  return (await loadFirestoreForWrite()).listings.setListingSold(id, isSold)
}

/** @throws ListingPartiallyDeletedError when the listing is gone but some photos stayed. */
export async function deleteListing(listing: Listing): Promise<void> {
  return (await loadFirestoreForWrite()).listings.deleteListing(listing)
}

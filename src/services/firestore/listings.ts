
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Query,
  type Timestamp,
  type Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore'
import type { Listing, ListingImage } from '../../types/listing'
import { CATEGORIES, CONDITIONS, FASHION_SUBCATEGORIES, MAX_LIST_READS } from '../../utils/constants'
import {
  ListingCreationCancelledError,
  ListingError,
  ListingPartiallyDeletedError,
  toListingError,
} from '../../utils/listingErrors'
import { requireId } from '../../utils/requireId'
import { searchTokens } from '../../utils/searchText'
import { isCanceled, StorageError, STORAGE_ERROR_MESSAGES } from '../../utils/storageErrors'
import { getFirebaseDb } from './db'
import { USER_LISTINGS_ORDER } from './listingsQuery'
import type { UploadProgress } from '../storageService'
import type { ProcessedImage } from '../imageService'

/**
 * Cloud Storage is needed only to save or delete photos, not to read listings, so
 * it is loaded then and not on start (Issue #79). One module instance: the import
 * is cached, so Storage is set up once. A failed download becomes a StorageError,
 * so the user sees a Polish message instead of the browser's text.
 */
async function loadStorage() {
  try {
    return await import('../storageService')
  } catch (error) {
    console.error('Nie udało się pobrać modułu Storage:', error)
    throw new StorageError(STORAGE_ERROR_MESSAGES.network, 'storage/module-load-failed')
  }
}

export const LISTINGS_COLLECTION = 'listings'
const MAX_DELETE_RETRIES = 2
const MAX_LISTING_IMAGES = 10

/** Automatic re-tries of one image upload before giving up (plan 4.3, step 3). */
export const MAX_UPLOAD_RETRIES = 2
export const UPLOAD_RETRY_DELAY_MS = 500

/**
 * Storage errors worth another attempt. Permission, quota, cancellation and
 * validation errors would fail the same way again, so they are not retried.
 */
const RETRYABLE_UPLOAD_CODES: ReadonlySet<string> = new Set([
  'storage/retry-limit-exceeded',
  'storage/invalid-checksum',
  'storage/server-file-wrong-size',
  'storage/unknown',
  'unknown',
])

const FASHION_SIZES: Record<string, string[]> = {
  women: [
    'XS', 'S', 'M', 'L', 'XL', 'XXL',
    '35', '36', '37', '38', '39', '40', '41', '42',
  ],
  men: [
    'S', 'M', 'L', 'XL', 'XXL', '3XL',
    '39', '40', '41', '42', '43', '44', '45', '46', '47',
  ],
  kids: [
    '56', '62', '68', '74', '80', '86', '92', '98',
    '104', '110', '116', '122', '128', '134',
    '140', '146', '152', '158', '164',
    '19', '20', '21', '22', '23', '24',
    '25', '26', '27', '28', '29', '30',
    '31', '32', '33', '34', '35', '36',
    '37', '38',
  ],
}

function isTimestamp(value: unknown): value is Timestamp {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof value.toDate === 'function'
  )
}

function toIso(value: Timestamp): string {
  return value.toDate().toISOString()
}

function isListingImage(value: unknown): value is ListingImage {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const image = value as Record<string, unknown>

  return (
    typeof image.id === 'string' &&
    typeof image.path === 'string' &&
    typeof image.thumbPath === 'string' &&
    typeof image.url === 'string' &&
    typeof image.thumbUrl === 'string' &&
    typeof image.width === 'number' &&
    Number.isInteger(image.width) &&
    image.width > 0 &&
    typeof image.height === 'number' &&
    Number.isInteger(image.height) &&
    image.height > 0
  )
}

/** Narrows a Firestore value to one of the app's allowed values (e.g. CATEGORIES). */
function isOneOf<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

export function docToListing(
  id: string,
  data: Record<string, unknown>,
): Listing | null {
  const {
    userId,
    title,
    description,
    price,
    category,
    condition,
    images,
    isSold,
    createdAt,
    updatedAt,
  } = data

  if (
    typeof userId !== 'string' ||
    typeof title !== 'string' ||
    typeof description !== 'string' ||
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    typeof category !== 'string' ||
    typeof condition !== 'string' ||
    !Array.isArray(images) ||
    !images.every(isListingImage) ||
    typeof isSold !== 'boolean' ||
    !isTimestamp(createdAt) ||
    !isTimestamp(updatedAt) ||
    !isOneOf(CATEGORIES, category) ||
    !isOneOf(CONDITIONS, condition)
  ) {
    return null
  }

  // The data model (CLAUDE.md): fashion always has a subcategory, nothing else has one.
  const { subcategory } = data
  const fashionSubcategory = isOneOf(FASHION_SUBCATEGORIES, subcategory) ? subcategory : undefined
  if (category === 'fashion' ? fashionSubcategory === undefined : subcategory !== undefined) {
    return null
  }

  const listing: Listing = {
    id,
    userId,
    title,
    description,
    price,
    category,
    condition,
    images,
    isSold,
    createdAt: toIso(createdAt),
    updatedAt: toIso(updatedAt),
  }

  if (fashionSubcategory !== undefined) {
    listing.subcategory = fashionSubcategory
  }

  if (typeof data.size === 'string') {
    listing.size = data.size
  }

  return listing
}

export interface CreateListingInput {
  userId: string
  title: string
  description: string
  price: number
  category: string
  condition: string
  subcategory?: string
  size?: string
}

export interface ImageToUpload {
  processed: ProcessedImage
}

/**
 * One position in the final photo list of an edited listing: a photo that
 * stays (by id) or a new upload (by its index in `added`).
 */
export type ImageSlot =
  | { kind: 'kept'; id: string }
  | { kind: 'added'; index: number }

export interface ImageChanges {
  kept: ListingImage[]
  added: ImageToUpload[]
  removed: ListingImage[]
  /**
   * The final order of the photos, as arranged in the form; the first one is
   * the main photo. Without it, kept photos come first, then the new ones.
   */
  order?: ImageSlot[]
}

function validateFields(
  input: Omit<CreateListingInput, 'userId'>,
): void {
  const title = input.title.trim()
  const description = input.description.trim()

  if (title.length < 3 || title.length > 100) {
    throw new Error(
      'Tytuł musi mieć od 3 do 100 znaków.',
    )
  }

  if (
    description.length < 10 ||
    description.length > 5000
  ) {
    throw new Error(
      'Opis musi mieć od 10 do 5000 znaków.',
    )
  }

  const cents = Math.round(input.price * 100)

  if (
    !Number.isFinite(input.price) ||
    input.price < 0.01 ||
    input.price > 999999.99 ||
    Math.abs(input.price * 100 - cents) >= 0.01
  ) {
    throw new Error(
      'Cena musi wynosić od 0,01 do 999 999,99 zł i mieć maksymalnie 2 miejsca po przecinku.',
    )
  }

  if (
    !CATEGORIES.some(
      (category) => category === input.category,
    )
  ) {
    throw new Error('Nieprawidłowa kategoria.')
  }

  if (
    !CONDITIONS.some(
      (condition) => condition === input.condition,
    )
  ) {
    throw new Error('Nieprawidłowy stan produktu.')
  }

  if (input.category === 'fashion') {
    const subcategory = input.subcategory ?? ''

    if (!Object.hasOwn(FASHION_SIZES, subcategory)) {
      throw new Error(
        'Nieprawidłowa podkategoria odzieży.',
      )
    }

    if (
      input.size !== undefined &&
      !FASHION_SIZES[subcategory].includes(input.size)
    ) {
      throw new Error(
        'Nieprawidłowy rozmiar dla wybranej kategorii.',
      )
    }
  }
}

function validateImageBelongsToListing(
  image: ListingImage,
  userId: string,
  listingId: string,
): void {
  requireId(image.id, 'zdjęcie')

  const prefix =
    `users/${userId}/listings/${listingId}/${image.id}`

  const match = /\.(webp|jpg)$/.exec(image.path)

  if (
    !match ||
    image.path !== `${prefix}.${match[1]}` ||
    image.thumbPath !== `${prefix}_thumb.${match[1]}`
  ) {
    throw new Error(
      'Zdjęcie nie należy do edytowanego ogłoszenia.',
    )
  }
}

/** The form's photos no longer match the stored ones (changed in another tab or on another device). */
const STALE_IMAGES =
  'Zdjęcia ogłoszenia zmieniły się w innej karcie lub na innym urządzeniu. Odśwież stronę, aby zobaczyć aktualne zdjęcia.'

function validateImageChanges(
  existing: ListingImage[],
  changes: ImageChanges,
  userId: string,
  listingId: string,
): void {
  const originals = new Map(
    existing.map((image) => [image.id, image]),
  )

  if (originals.size !== existing.length) {
    throw new Error(
      'Ogłoszenie zawiera zduplikowane identyfikatory zdjęć.',
    )
  }

  const supplied = [
    ...changes.kept,
    ...changes.removed,
  ]

  const seen = new Set<string>()

  for (const image of supplied) {
    if (!isListingImage(image)) {
      throw new Error(
        'Nieprawidłowe dane zdjęcia.',
      )
    }

    validateImageBelongsToListing(
      image,
      userId,
      listingId,
    )

    const original = originals.get(image.id)

    if (
      !original ||
      original.path !== image.path ||
      original.thumbPath !== image.thumbPath ||
      original.url !== image.url ||
      original.thumbUrl !== image.thumbUrl ||
      original.width !== image.width ||
      original.height !== image.height ||
      seen.has(image.id)
    ) {
      throw new Error(STALE_IMAGES)
    }

    seen.add(image.id)
  }

  if (seen.size !== existing.length) {
    throw new Error(STALE_IMAGES)
  }
}

async function cleanupUploadedPaths(
  paths: string[],
  listingError: Error,
): Promise<never> {
  if (paths.length > 0) {
    try {
      await (await loadStorage()).deleteListingImages(paths)
    } catch (cleanupError) {
      console.error(
        'Nie udało się usunąć przesłanych zdjęć po błędzie:',
        cleanupError,
      )

      throw new Error(
        `${listingError.message} Dodatkowo nie udało się posprzątać przesłanych zdjęć.`,
        { cause: cleanupError },
      )
    }
  }

  throw listingError
}

async function deleteWithRetries(
  images: ListingImage[],
): Promise<void> {
  let lastError: unknown

  for (
    let attempt = 0;
    attempt <= MAX_DELETE_RETRIES;
    attempt++
  ) {
    try {
      await (await loadStorage()).deleteListingFolder(images)
      return
    } catch (error) {
      lastError = error
    }
  }

  throw lastError
}

export interface CreateListingOptions {
  /** Cancels publishing while images upload; ignored once the document save has started. */
  signal?: AbortSignal
  /** Called right before the document is saved: from then on publishing cannot be cancelled. */
  onSaving?: () => void
}

async function cancelAfterCleanup(paths: string[]): Promise<never> {
  let cleanupError: unknown

  if (paths.length > 0) {
    try {
      await (await loadStorage()).deleteListingImages(paths)
    } catch (error) {
      cleanupError = error
      console.error(
        'Nie udało się usunąć przesłanych zdjęć po anulowaniu publikacji:',
        error,
      )
    }
  }

  throw new ListingCreationCancelledError(cleanupError !== undefined, cleanupError)
}

function isRetryableUpload(error: unknown): boolean {
  return error instanceof StorageError && RETRYABLE_UPLOAD_CODES.has(error.code)
}

function waitUnlessAborted(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }

    const timer = setTimeout(done, ms)

    function done() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }

    signal?.addEventListener('abort', done, { once: true })
  })
}

const INVALID_ORDER = 'Kolejność zdjęć jest nieprawidłowa.'

/**
 * Checks that `order` names every kept photo and every new upload exactly
 * once, so the saved list can never drop or repeat a photo.
 */
function validateImageOrder(changes: ImageChanges): void {
  const { order } = changes

  if (order === undefined) return

  const keptIds = new Set(changes.kept.map((image) => image.id))
  const seenKept = new Set<string>()
  const seenAdded = new Set<number>()

  for (const slot of order) {
    if (slot.kind === 'kept') {
      if (!keptIds.has(slot.id) || seenKept.has(slot.id)) {
        throw new Error(INVALID_ORDER)
      }
      seenKept.add(slot.id)
    } else {
      if (
        !Number.isInteger(slot.index) ||
        slot.index < 0 ||
        slot.index >= changes.added.length ||
        seenAdded.has(slot.index)
      ) {
        throw new Error(INVALID_ORDER)
      }
      seenAdded.add(slot.index)
    }
  }

  if (
    seenKept.size !== changes.kept.length ||
    seenAdded.size !== changes.added.length
  ) {
    throw new Error(INVALID_ORDER)
  }
}

/** The saved photo list: in `order` when given, otherwise kept then new. */
function orderImages(
  changes: ImageChanges,
  uploaded: ListingImage[],
): ListingImage[] {
  if (changes.order === undefined) {
    return [...changes.kept, ...uploaded]
  }

  const keptById = new Map(changes.kept.map((image) => [image.id, image]))

  // validateImageOrder() guarantees that every slot resolves to a photo.
  return changes.order.map((slot) =>
    slot.kind === 'kept'
      ? keptById.get(slot.id) as ListingImage
      : uploaded[slot.index],
  )
}

/**
 * Uploads one image, re-trying transient Storage errors. Each attempt gets a
 * new image id and removes its own partial files on failure, so re-tries
 * leave nothing behind.
 */
async function uploadWithRetries(
  userId: string,
  listingId: string,
  processed: ProcessedImage,
  onProgress: UploadProgress,
  signal?: AbortSignal,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await (await loadStorage()).uploadListingImage(userId, listingId, processed, onProgress, signal)
    } catch (error) {
      if (attempt >= MAX_UPLOAD_RETRIES || signal?.aborted || !isRetryableUpload(error)) {
        throw error
      }

      await waitUnlessAborted(UPLOAD_RETRY_DELAY_MS * (attempt + 1), signal)

      if (signal?.aborted) {
        throw error
      }
    }
  }
}

function uploadFailure(error: unknown, index: number, total: number): Error {
  const reason = error instanceof Error ? error.message : STORAGE_ERROR_MESSAGES.unknown

  return new Error(
    `Nie udało się przesłać zdjęcia ${index + 1} z ${total}. ${reason}`,
    { cause: error },
  )
}

function saveFailure(error: unknown): ListingError {
  const listingError = toListingError(error)

  return new ListingError(
    `Nie udało się zapisać ogłoszenia. ${listingError.message}`,
    listingError.code,
  )
}

// ── GET ────────────────────────────────────────────────────────

export async function getListing(
  id: string,
): Promise<Listing | null> {
  requireId(id, 'ogłoszenie')

  try {
    const db = getFirebaseDb()

    const snap = await getDoc(
      doc(db, LISTINGS_COLLECTION, id),
    )

    if (!snap.exists()) {
      return null
    }

    return docToListing(snap.id, snap.data())
  } catch (error) {
    throw toListingError(error)
  }
}

/**
 * One user's newest listings, at most as many as the rules let a list have (Issue #84). An
 * account will be allowed fewer, so nothing is left out.
 */
const userListingsQuery = (userId: string) =>
  query(
    collection(getFirebaseDb(), LISTINGS_COLLECTION),
    where('userId', '==', userId),
    orderBy(...USER_LISTINGS_ORDER),
    limit(MAX_LIST_READS),
  )

export async function getUserListings(
  userId: string,
): Promise<Listing[]> {
  requireId(userId, 'użytkownik')

  try {
    const snap = await getDocs(userListingsQuery(userId))

    return snap.docs
      .map((item) => docToListing(item.id, item.data()))
      .filter(
        (item): item is Listing => item !== null,
      )
  } catch (error) {
    throw toListingError(error)
  }
}

// ── REAL-TIME ──────────────────────────────────────────────────

/** One delivery of a listings listener (Issue #54). */
export interface ListingsSnapshot {
  listings: Listing[]
  /**
   * True when the data comes from the local cache, not the server (e.g. while
   * offline): it may be out of date until the server answers.
   */
  fromCache: boolean
}

export type ListingsSnapshotHandler = (snapshot: ListingsSnapshot) => void
export type ListingsErrorHandler = (error: ListingError) => void

/** Starts a listener. A failure to start is reported like its other errors: never synchronously. */
export function listenOrReport(start: () => Unsubscribe, onError: ListingsErrorHandler): Unsubscribe {
  try {
    return start()
  } catch (error) {
    // E.g. no emulator configured. Nothing is reported after unsubscribing.
    let active = true
    queueMicrotask(() => {
      if (active) onError(toListingError(error))
    })
    return () => {
      active = false
    }
  }
}

/**
 * Shared listener: maps documents (invalid ones skipped, as in `getUserListings`)
 * and reports errors as `ListingError`. Firestore itself reconnects after a
 * dropped connection; an error ends the listener, so callers subscribe again
 * to retry.
 */
function listenToListings(
  buildQuery: () => Query,
  onNext: ListingsSnapshotHandler,
  onError: ListingsErrorHandler,
): Unsubscribe {
  return listenOrReport(
    () =>
      onSnapshot(
        buildQuery(),
        // Cache/server changes are reported too, so the UI knows when the data is current again.
        { includeMetadataChanges: true },
        (snapshot) => {
          onNext({
            listings: snapshot.docs
              // A listing being saved has no server timestamps yet: estimate them,
              // so it shows at once instead of being skipped as invalid.
              .map((item) => docToListing(item.id, item.data({ serverTimestamps: 'estimate' })))
              .filter((item): item is Listing => item !== null),
            fromCache: snapshot.metadata.fromCache,
          })
        },
        (error) => onError(toListingError(error)),
      ),
    onError,
  )
}

/**
 * Listens to the listings with the given ids (FAVORITES, Issue #84), in no particular order.
 * Those that do not exist are missing from the answer. Firestore takes at most 30 ids.
 *
 * @returns A function that stops the listener.
 */
export function subscribeToListingsByIds(
  ids: readonly string[],
  onNext: ListingsSnapshotHandler,
  onError: ListingsErrorHandler,
): Unsubscribe {
  return listenToListings(
    // The limit changes nothing here; the rules refuse a list without one.
    () => query(collection(getFirebaseDb(), LISTINGS_COLLECTION), where(documentId(), 'in', ids), limit(ids.length)),
    onNext,
    onError,
  )
}

/**
 * Listens to one user's newest listings ("Moje ogłoszenia", used by the PROFILE page in #57).
 *
 * @throws Error synchronously when `userId` is not a valid id.
 * @returns A function that stops the listener.
 */
export function subscribeToUserListings(
  userId: string,
  onNext: ListingsSnapshotHandler,
  onError: ListingsErrorHandler,
): Unsubscribe {
  requireId(userId, 'użytkownik')

  return listenToListings(
    () => userListingsQuery(userId),
    onNext,
    onError,
  )
}

/** One delivery of a single listing's listener; `null` when there is no such listing. */
export interface ListingSnapshot {
  listing: Listing | null
  fromCache: boolean
}

/** Listens to one listing by its id (PRODUCT DETAILS, EDIT LISTING): one read, then its changes. */
export function subscribeToListing(
  id: string,
  onNext: (snapshot: ListingSnapshot) => void,
  onError: ListingsErrorHandler,
): Unsubscribe {
  requireId(id, 'ogłoszenie')

  return listenOrReport(
    () =>
      onSnapshot(
        doc(getFirebaseDb(), LISTINGS_COLLECTION, id),
        { includeMetadataChanges: true },
        (snapshot) => {
          const data = snapshot.data({ serverTimestamps: 'estimate' })
          onNext({
            listing: data === undefined ? null : docToListing(snapshot.id, data),
            fromCache: snapshot.metadata.fromCache,
          })
        },
        (error) => onError(toListingError(error)),
      ),
    onError,
  )
}

// ── CREATE ─────────────────────────────────────────────────────

/**
 * Creates a listing (plan 4.3): images are uploaded one by one, the document
 * is saved only after all of them succeed. On any failure or cancellation
 * before the save, the files uploaded so far are removed (best effort).
 *
 * @throws ListingCreationCancelledError when `options.signal` aborts before the save.
 */
export async function createListing(
  input: CreateListingInput,
  images: ImageToUpload[],
  onProgress?: (overallPercent: number) => void,
  options: CreateListingOptions = {},
): Promise<Listing> {
  const { signal, onSaving } = options

  requireId(input.userId, 'użytkownik')
  validateFields(input)

  if (
    images.length < 1 ||
    images.length > MAX_LISTING_IMAGES
  ) {
    throw new Error(
      'Ogłoszenie musi zawierać od 1 do 10 zdjęć.',
    )
  }

  const db = getFirebaseDb()

  const listingRef = doc(
    collection(db, LISTINGS_COLLECTION),
  )

  const listingId = listingRef.id
  const uploadedImages: ListingImage[] = []
  const uploadedPaths: string[] = []

  for (let i = 0; i < images.length; i++) {
    if (signal?.aborted) {
      return cancelAfterCleanup(uploadedPaths)
    }

    const imageProgress: UploadProgress = (percent) => {
      onProgress?.(
        Math.min(
          99,
          Math.round(
            ((i + percent / 100) / images.length) * 100,
          ),
        ),
      )
    }

    let result

    try {
      result = await uploadWithRetries(
        input.userId,
        listingId,
        images[i].processed,
        imageProgress,
        signal,
      )
    } catch (error) {
      if (signal?.aborted || isCanceled(error)) {
        return cancelAfterCleanup(uploadedPaths)
      }

      return cleanupUploadedPaths(
        uploadedPaths,
        uploadFailure(error, i, images.length),
      )
    }

    uploadedImages.push(result.image)

    uploadedPaths.push(
      result.image.path,
      result.image.thumbPath,
    )
  }

  // Last moment to cancel: once the save starts it runs to completion.
  if (signal?.aborted) {
    return cancelAfterCleanup(uploadedPaths)
  }

  onSaving?.()

  const firestoreData: Record<string, unknown> = {
    userId: input.userId,
    title: input.title.trim(),
    description: input.description.trim(),
    price: input.price,
    category: input.category,
    condition: input.condition,
    images: uploadedImages,
    searchTokens: searchTokens(input.title, input.description),
    isSold: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  if (input.category === 'fashion') {
    firestoreData.subcategory = input.subcategory

    if (input.size?.trim()) {
      firestoreData.size = input.size.trim()
    }
  }

  try {
    await setDoc(listingRef, firestoreData)
  } catch (error) {
    return cleanupUploadedPaths(
      uploadedPaths,
      saveFailure(error),
    )
  }

  onProgress?.(100)

  const now = new Date().toISOString()

  return {
    id: listingId,
    userId: input.userId,
    title: input.title.trim(),
    description: input.description.trim(),
    price: input.price,
    category: input.category as Listing['category'],
    condition: input.condition as Listing['condition'],
    ...(
      input.category === 'fashion' &&
      input.subcategory
        ? {
            subcategory:
              input.subcategory as Listing['subcategory'],
          }
        : {}
    ),
    ...(
      input.category === 'fashion' &&
      input.size?.trim()
        ? {
            size: input.size.trim(),
          }
        : {}
    ),
    images: uploadedImages,
    isSold: false,
    createdAt: now,
    updatedAt: now,
  }
}

// ── UPDATE ─────────────────────────────────────────────────────

export async function updateListing(
  id: string,
  input: Omit<CreateListingInput, 'userId'>,
  imageChanges: ImageChanges,
  onProgress?: (overallPercent: number) => void,
): Promise<Listing> {
  requireId(id, 'ogłoszenie')
  validateFields(input)

  const db = getFirebaseDb()
  const listingRef = doc(db, LISTINGS_COLLECTION, id)

  let existingSnap

  try {
    existingSnap = await getDoc(listingRef)
  } catch (error) {
    throw toListingError(error)
  }

  if (!existingSnap.exists()) {
    throw toListingError({
      code: 'not-found',
    })
  }

  const existing = docToListing(
    existingSnap.id,
    existingSnap.data(),
  )

  if (!existing) {
    throw new Error(
      'Nieprawidłowe dane ogłoszenia w Firestore.',
    )
  }

  validateImageChanges(
    existing.images,
    imageChanges,
    existing.userId,
    id,
  )
  validateImageOrder(imageChanges)

  const imageCount =
    imageChanges.kept.length +
    imageChanges.added.length

  if (
    imageCount < 1 ||
    imageCount > MAX_LISTING_IMAGES
  ) {
    throw new Error(
      'Ogłoszenie musi zawierać od 1 do 10 zdjęć.',
    )
  }

  const uploadedImages: ListingImage[] = []
  const uploadedPaths: string[] = []

  // Sequential, with the same automatic re-tries as publishing (section 4.3).
  for (
    let i = 0;
    i < imageChanges.added.length;
    i++
  ) {
    const imageProgress: UploadProgress = (percent) => {
      onProgress?.(
        Math.min(
          99,
          Math.round(
            (
              (i + percent / 100) /
              imageChanges.added.length
            ) * 100,
          ),
        ),
      )
    }

    try {
      const result = await uploadWithRetries(
        existing.userId,
        id,
        imageChanges.added[i].processed,
        imageProgress,
      )

      uploadedImages.push(result.image)

      uploadedPaths.push(
        result.image.path,
        result.image.thumbPath,
      )
    } catch (error) {
      return cleanupUploadedPaths(
        uploadedPaths,
        uploadFailure(error, i, imageChanges.added.length),
      )
    }
  }

  const allImages = orderImages(imageChanges, uploadedImages)

  const updateData: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    price: input.price,
    category: input.category,
    condition: input.condition,
    images: allImages,
    searchTokens: searchTokens(input.title, input.description),
    updatedAt: serverTimestamp(),
    subcategory:
      input.category === 'fashion'
        ? input.subcategory
        : deleteField(),
    size:
      input.category === 'fashion' &&
      input.size?.trim()
        ? input.size.trim()
        : deleteField(),
  }

  try {
    await updateDoc(listingRef, updateData)
  } catch (error) {
    return cleanupUploadedPaths(
      uploadedPaths,
      toListingError(error),
    )
  }

  if (imageChanges.removed.length > 0) {
    try {
      await deleteWithRetries(
        imageChanges.removed,
      )
    } catch (error) {
      console.error(
        'Ogłoszenie zaktualizowano, lecz nie usunięto starych zdjęć:',
        error,
      )
    }
  }

  onProgress?.(100)

  try {
    const snap = await getDoc(listingRef)

    if (snap.exists()) {
      const listing = docToListing(
        snap.id,
        snap.data(),
      )

      if (listing) {
        return listing
      }
    }
  } catch (error) {
    console.warn(
      'Nie udało się odczytać zaktualizowanego ogłoszenia:',
      error,
    )
  }

  return {
    ...existing,
    title: input.title.trim(),
    description: input.description.trim(),
    price: input.price,
    category: input.category as Listing['category'],
    condition: input.condition as Listing['condition'],
    subcategory:
      input.category === 'fashion'
        ? input.subcategory as Listing['subcategory']
        : undefined,
    size:
      input.category === 'fashion'
        ? input.size?.trim() || undefined
        : undefined,
    images: allImages,
    updatedAt: new Date().toISOString(),
  }
}

// ── SOLD ───────────────────────────────────────────────────────

export async function setListingSold(
  id: string,
  isSold: boolean,
): Promise<void> {
  requireId(id, 'ogłoszenie')

  try {
    const db = getFirebaseDb()

    await updateDoc(
      doc(db, LISTINGS_COLLECTION, id),
      {
        isSold,
        updatedAt: serverTimestamp(),
      },
    )
  } catch (error) {
    throw toListingError(error)
  }
}

// ── DELETE ─────────────────────────────────────────────────────
/**
 * The photos to remove with a listing: those of the stored document, plus
 * those the page still knows about. The page's copy can be out of date (the
 * listing edited in another tab); without the stored list its new photos
 * would stay in Storage. A photo already gone is skipped by the clean-up.
 */
function photosToDelete(
  stored: ListingImage[],
  known: ListingImage[],
): ListingImage[] {
  const storedIds = new Set(stored.map((image) => image.id))

  return [
    ...stored,
    ...known.filter((image) => !storedIds.has(image.id)),
  ]
}

export async function deleteListing(
  listing: Listing,
): Promise<void> {
  requireId(listing.id, 'ogłoszenie')
  requireId(listing.userId, 'użytkownik')

  const db = getFirebaseDb()
  const listingRef = doc(db, LISTINGS_COLLECTION, listing.id)

  // Read first: nothing is deleted if the current photo list is unknown.
  let snap

  try {
    snap = await getDoc(listingRef)
  } catch (error) {
    throw toListingError(error)
  }

  const stored = snap.exists()
    ? docToListing(snap.id, snap.data())
    : null

  if (snap.exists() && !stored) {
    throw new Error(
      'Nieprawidłowe dane ogłoszenia w Firestore.',
    )
  }

  const images = photosToDelete(
    stored?.images ?? [],
    listing.images,
  )

  for (const image of images) {
    validateImageBelongsToListing(
      image,
      listing.userId,
      listing.id,
    )
  }

  // Already deleted (e.g. in another tab): only the photos are left to clean up.
  if (stored) {
    try {
      await deleteDoc(listingRef)
    } catch (error) {
      throw toListingError(error)
    }
  }

  if (images.length === 0) {
    return
  }

  try {
    await deleteWithRetries(
      images,
    )
  } catch (error) {
    console.error(
      'Usunięto dokument, ale zdjęcia pozostały w Storage:',
      error,
    )

    throw new ListingPartiallyDeletedError(error)
  }
}

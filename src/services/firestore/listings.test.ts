
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Listing, ListingImage } from '../../types/listing'
import {
  createListing,
  deleteListing,
  getListing,
  getUserListings,
  MAX_UPLOAD_RETRIES,
  setListingSold,
  subscribeToListingsByIds,
  subscribeToUserListings,
  UPLOAD_RETRY_DELAY_MS,
  updateListing,
  type CreateListingInput,
  type ImageChanges,
} from './listings'
import { isListingCreationCancelled, ListingCreationCancelledError } from '../../utils/listingErrors'
import { MAX_LIST_READS } from '../../utils/constants'
import { searchTokens } from '../../utils/searchText'
import { StorageError } from '../../utils/storageErrors'

// ── Firebase mocks ─────────────────────────────────────────────

vi.mock('firebase/firestore', () => {
  const serverTimestamp = vi.fn(() => ({
    _sentinel: 'serverTimestamp',
  }))

  const deleteField = vi.fn(() => ({
    _sentinel: 'deleteField',
  }))

  const toDate = vi.fn(
    () => new Date('2026-01-01T00:00:00Z'),
  )

  const mockTimestamp = { toDate }

  return {
    collection: vi.fn((_db: unknown, name: string) => ({
      path: name,
    })),

    doc: vi.fn((_dbOrCol: unknown, ...rest: string[]) => ({
      id: rest[rest.length - 1] ?? 'auto-id-123',
      path: `listings/${rest[rest.length - 1] ?? 'auto-id-123'}`,
    })),

    getDoc: vi.fn(),
    getDocs: vi.fn(),
    onSnapshot: vi.fn(),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),

    query: vi.fn((...args: unknown[]) => args),
    where: vi.fn((...args: unknown[]) => ({ where: args })),
    orderBy: vi.fn((...args: unknown[]) => ({ orderBy: args })),
    limit: vi.fn((count: number) => ({ limit: count })),
    documentId: vi.fn(() => '__name__'),

    serverTimestamp,
    deleteField,

    __mockTimestamp: mockTimestamp,
  }
})

vi.mock('./db', () => ({
  getFirebaseDb: vi.fn(() => ({})),
}))

vi.mock('../storageService', () => ({
  uploadListingImage: vi.fn(),
  deleteListingImages: vi.fn(),
  deleteListingFolder: vi.fn(),
}))

vi.mock('../imageService', () => ({}))

const firestore = await import('firebase/firestore')

const {
  uploadListingImage,
  deleteListingImages,
  deleteListingFolder,
} = await import('../storageService')

const mockedGetDoc = vi.mocked(firestore.getDoc)
const mockedGetDocs = vi.mocked(firestore.getDocs)
const mockedOnSnapshot = vi.mocked(firestore.onSnapshot)
const mockedWhere = vi.mocked(firestore.where)
const { getFirebaseDb } = await import('./db')
const mockedSetDoc = vi.mocked(firestore.setDoc)
const mockedUpdateDoc = vi.mocked(firestore.updateDoc)
const mockedDeleteDoc = vi.mocked(firestore.deleteDoc)

const mockedUpload = vi.mocked(uploadListingImage)
const mockedDeleteImages = vi.mocked(deleteListingImages)
const mockedDeleteFolder = vi.mocked(deleteListingFolder)

const mockTimestamp = (
  firestore as unknown as {
    __mockTimestamp: {
      toDate: () => Date
    }
  }
).__mockTimestamp

// ── Helpers ────────────────────────────────────────────────────

function firestoreDoc(
  id: string,
  data: Record<string, unknown>,
) {
  return {
    exists: () => true,
    id,
    data: () => data,
  }
}

function emptyDoc() {
  return {
    exists: () => false,
    id: 'x',
    data: () => ({}),
  }
}

function makeImage(id: string): ListingImage {
  return {
    id,
    path: `users/user-1/listings/listing-1/${id}.webp`,
    thumbPath: `users/user-1/listings/listing-1/${id}_thumb.webp`,
    url: `https://example.com/${id}.webp`,
    thumbUrl: `https://example.com/${id}_thumb.webp`,
    width: 800,
    height: 600,
  }
}

const MOCK_IMAGE = makeImage('img-1')

const VALID_DATA: Record<string, unknown> = {
  userId: 'user-1',
  title: 'Test',
  description: 'Description here',
  price: 50,
  category: 'electronics',
  condition: 'new',
  images: [MOCK_IMAGE],
  isSold: false,
  createdAt: mockTimestamp,
  updatedAt: mockTimestamp,
}

// ── subscribeToListingsByIds / subscribeToUserListings ──────────────

const IDS = ['l1', 'l2']
const NEWEST_OF_USER = [
  { path: 'listings' },
  { where: ['userId', '==', 'user-1'] },
  { orderBy: ['createdAt', 'desc'] },
  { limit: MAX_LIST_READS },
]

/** A query snapshot as `onSnapshot` delivers it; `data()` records the options it got. */
function querySnapshot(
  docs: { id: string; data: Record<string, unknown> }[],
  fromCache = false,
) {
  return {
    metadata: { fromCache, hasPendingWrites: false },
    docs: docs.map(({ id, data }) => ({ id, data: vi.fn(() => data) })),
  }
}

type SnapshotNext = (snapshot: ReturnType<typeof querySnapshot>) => void
type SnapshotError = (error: unknown) => void

/** Captures the options and callbacks the service passes to `onSnapshot`. */
function captureListener() {
  const unsubscribe = vi.fn()
  const captured: { next?: SnapshotNext; error?: SnapshotError; options?: unknown } = {}
  mockedOnSnapshot.mockImplementationOnce(((
    _query: unknown,
    options: unknown,
    next: SnapshotNext,
    error: SnapshotError,
  ) => {
    captured.options = options
    captured.next = next
    captured.error = error
    return unsubscribe
  }) as never)
  return { captured, unsubscribe }
}

describe('subscribeToListingsByIds', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedOnSnapshot.mockReset()
  })

  it('asks only for the given listings, at most as many as there are ids (Issue #84)', () => {
    captureListener()

    subscribeToListingsByIds(IDS, vi.fn(), vi.fn())

    expect(firestore.query).toHaveBeenCalledWith(
      { path: 'listings' },
      { where: ['__name__', 'in', IDS] },
      { limit: IDS.length },
    )
  })

  it('listens to the listings collection, metadata changes included', () => {
    const { captured } = captureListener()

    subscribeToListingsByIds(IDS, vi.fn(), vi.fn())

    expect(firestore.collection).toHaveBeenCalledWith(expect.anything(), 'listings')
    expect(captured.options).toEqual({ includeMetadataChanges: true })
  })

  it('maps valid documents, skips invalid ones and reports the cache flag', () => {
    const { captured } = captureListener()
    const onNext = vi.fn()

    subscribeToListingsByIds(IDS, onNext, vi.fn())
    const snapshot = querySnapshot(
      [
        { id: 'l1', data: VALID_DATA },
        { id: 'bad', data: { ...VALID_DATA, price: 'free' } },
      ],
      true,
    )
    captured.next?.(snapshot)

    expect(onNext).toHaveBeenCalledWith({
      listings: [expect.objectContaining({ id: 'l1', title: 'Test' })],
      fromCache: true,
    })
    // Pending server timestamps are estimated, so a listing still being saved shows at once.
    expect(snapshot.docs[0].data).toHaveBeenCalledWith({ serverTimestamps: 'estimate' })
  })

  it('skips documents outside the data model without ending the listener (Issue #55)', () => {
    const { captured, unsubscribe } = captureListener()
    const onNext = vi.fn()
    const onError = vi.fn()

    subscribeToListingsByIds(IDS, onNext, onError)
    captured.next?.(
      querySnapshot([
        { id: 'ok', data: VALID_DATA },
        { id: 'unknown-category', data: { ...VALID_DATA, category: 'cars' } },
        { id: 'unknown-condition', data: { ...VALID_DATA, condition: 'broken' } },
        { id: 'fashion-no-sub', data: { ...VALID_DATA, category: 'fashion' } },
        { id: 'fashion-bad-sub', data: { ...VALID_DATA, category: 'fashion', subcategory: 'pets' } },
        { id: 'sub-outside-fashion', data: { ...VALID_DATA, subcategory: 'women' } },
        { id: 'bad-images', data: { ...VALID_DATA, images: [null] } },
        { id: 'fashion-ok', data: { ...VALID_DATA, category: 'fashion', subcategory: 'kids' } },
      ]),
    )

    expect(onNext).toHaveBeenCalledWith({
      listings: [
        expect.objectContaining({ id: 'ok' }),
        expect.objectContaining({ id: 'fashion-ok', subcategory: 'kids' }),
      ],
      fromCache: false,
    })
    expect(onError).not.toHaveBeenCalled()
    expect(unsubscribe).not.toHaveBeenCalled()
  })

  it('reports an empty collection as an empty list', () => {
    const { captured } = captureListener()
    const onNext = vi.fn()

    subscribeToListingsByIds(IDS, onNext, vi.fn())
    captured.next?.(querySnapshot([]))

    expect(onNext).toHaveBeenCalledWith({ listings: [], fromCache: false })
  })

  it('turns listener errors into ListingError messages', () => {
    const { captured } = captureListener()
    const onError = vi.fn()

    subscribeToListingsByIds(IDS, vi.fn(), onError)
    captured.error?.({ code: 'unavailable' })

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'ListingError',
        code: 'unavailable',
        message: 'Usługa jest chwilowo niedostępna. Spróbuj ponownie.',
      }),
    )
  })

  it('returns the Firestore unsubscribe function', () => {
    const { unsubscribe } = captureListener()

    const stop = subscribeToListingsByIds(IDS, vi.fn(), vi.fn())
    stop()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('reports a missing Firestore setup as an error, asynchronously', async () => {
    vi.mocked(getFirebaseDb).mockImplementationOnce(() => {
      throw new Error('Firestore is only available in emulator mode')
    })
    const onError = vi.fn()

    subscribeToListingsByIds(IDS, vi.fn(), onError)

    expect(onError).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ name: 'ListingError' }))
    expect(mockedOnSnapshot).not.toHaveBeenCalled()
  })

  it('does not report the setup error after unsubscribing', async () => {
    vi.mocked(getFirebaseDb).mockImplementationOnce(() => {
      throw new Error('no emulator')
    })
    const onError = vi.fn()

    const stop = subscribeToListingsByIds(IDS, vi.fn(), onError)
    stop()
    await Promise.resolve()

    expect(onError).not.toHaveBeenCalled()
  })
})

describe('subscribeToUserListings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedOnSnapshot.mockReset()
  })

  it('asks for the newest ones only, up to the limit of the rules (Issue #84)', () => {
    captureListener()

    subscribeToUserListings('user-1', vi.fn(), vi.fn())

    expect(firestore.query).toHaveBeenCalledWith(...NEWEST_OF_USER)
  })

  it("queries only the user's listings and maps them", () => {
    const { captured } = captureListener()
    const onNext = vi.fn()

    subscribeToUserListings('user-1', onNext, vi.fn())
    captured.next?.(querySnapshot([{ id: 'l1', data: VALID_DATA }]))

    expect(mockedWhere).toHaveBeenCalledWith('userId', '==', 'user-1')
    expect(onNext).toHaveBeenCalledWith({
      listings: [expect.objectContaining({ id: 'l1', userId: 'user-1' })],
      fromCache: false,
    })
  })

  it('rejects an invalid user id before touching Firestore', () => {
    expect(() => subscribeToUserListings('../x', vi.fn(), vi.fn())).toThrow(
      'Nieprawidłowy identyfikator: użytkownik.',
    )
    expect(mockedOnSnapshot).not.toHaveBeenCalled()
  })

  it('reports listener errors', () => {
    const { captured } = captureListener()
    const onError = vi.fn()

    subscribeToUserListings('user-1', vi.fn(), onError)
    captured.error?.({ code: 'permission-denied' })

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'permission-denied' }),
    )
  })
})

// ── getListing ─────────────────────────────────────────────────

describe('getListing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedGetDoc.mockReset()
  })

  it('returns a Listing for an existing document', async () => {
    mockedGetDoc.mockResolvedValueOnce(
      firestoreDoc('listing-1', VALID_DATA) as never,
    )

    const listing = await getListing('listing-1')

    expect(listing).not.toBeNull()
    expect(listing!.id).toBe('listing-1')
    expect(listing!.userId).toBe('user-1')
    expect(listing!.createdAt).toBe(
      '2026-01-01T00:00:00.000Z',
    )
  })

  it('returns null for a missing document', async () => {
    mockedGetDoc.mockResolvedValueOnce(
      emptyDoc() as never,
    )

    expect(await getListing('missing')).toBeNull()
  })

  it('returns null for a document with invalid data', async () => {
    mockedGetDoc.mockResolvedValueOnce(
      firestoreDoc('bad', {
        ...VALID_DATA,
        price: 'not a number',
      }) as never,
    )

    expect(await getListing('bad')).toBeNull()
  })

  it('includes subcategory and size for fashion listings', async () => {
    mockedGetDoc.mockResolvedValueOnce(
      firestoreDoc('fashion-1', {
        ...VALID_DATA,
        category: 'fashion',
        subcategory: 'women',
        size: 'M',
      }) as never,
    )

    const listing = await getListing('fashion-1')

    expect(listing!.subcategory).toBe('women')
    expect(listing!.size).toBe('M')
  })

  it('throws ListingError on Firestore failure', async () => {
    mockedGetDoc.mockRejectedValueOnce({
      code: 'unavailable',
    })

    await expect(
      getListing('id'),
    ).rejects.toThrow(
      'Usługa jest chwilowo niedostępna',
    )
  })
})

// ── getUserListings ────────────────────────────────────────────

describe('getUserListings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedGetDocs.mockReset()
  })

  it('returns listings for a user', async () => {
    mockedGetDocs.mockResolvedValueOnce({
      docs: [
        firestoreDoc('l1', VALID_DATA),
        firestoreDoc('l2', VALID_DATA),
      ],
    } as never)

    const listings = await getUserListings('user-1')

    expect(listings).toHaveLength(2)
    expect(firestore.query).toHaveBeenCalledWith(...NEWEST_OF_USER)
  })

  it('skips invalid documents', async () => {
    mockedGetDocs.mockResolvedValueOnce({
      docs: [
        firestoreDoc('ok', VALID_DATA),
        firestoreDoc('bad', {
          ...VALID_DATA,
          title: 123,
        }),
      ],
    } as never)

    const listings = await getUserListings('user-1')

    expect(listings).toHaveLength(1)
  })
})

// ── createListing ──────────────────────────────────────────────

describe('createListing', () => {
  const input: CreateListingInput = {
    userId: 'user-1',
    title: 'New item',
    description: 'A test description',
    price: 25.5,
    category: 'electronics',
    condition: 'new',
  }

  const processed = {} as never

  beforeEach(() => {
    vi.clearAllMocks()

    mockedUpload.mockReset()
    mockedSetDoc.mockReset()
    mockedDeleteImages.mockReset()

    mockedUpload.mockResolvedValue({
      image: MOCK_IMAGE,
      mainTask: {} as never,
      thumbTask: {} as never,
    })

    mockedSetDoc.mockResolvedValue(undefined)
    mockedDeleteImages.mockResolvedValue(undefined)
  })

  it('uploads images then creates document', async () => {
    const listing = await createListing(
      input,
      [{ processed }],
    )

    expect(mockedUpload).toHaveBeenCalledTimes(1)
    expect(mockedSetDoc).toHaveBeenCalledTimes(1)

    expect(
      mockedUpload.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockedSetDoc.mock.invocationCallOrder[0],
    )

    expect(listing.title).toBe('New item')
    expect(listing.images).toHaveLength(1)
    expect(listing.isSold).toBe(false)
  })

  it('reports progress during upload', async () => {
    const progress: number[] = []

    await createListing(
      input,
      [{ processed }],
      (percent) => progress.push(percent),
    )

    expect(progress.length).toBeGreaterThan(0)
    expect(progress.at(-1)).toBe(100)
  })

  it('saves the words the listing is found by (Issue #84)', async () => {
    await createListing(input, [{ processed }])

    const saved = mockedSetDoc.mock.calls[0][1] as Record<string, unknown>
    expect(saved.searchTokens).toEqual(searchTokens(input.title, input.description))
  })

  it('cleans up images if setDoc fails', async () => {
    mockedSetDoc.mockRejectedValueOnce({
      code: 'permission-denied',
    })

    await expect(
      createListing(input, [{ processed }]),
    ).rejects.toThrow()

    expect(mockedDeleteImages).toHaveBeenCalledWith([
      MOCK_IMAGE.path,
      MOCK_IMAGE.thumbPath,
    ])
  })

  it('cleans up images if upload fails midway', async () => {
    mockedUpload
      .mockResolvedValueOnce({
        image: MOCK_IMAGE,
        mainTask: {} as never,
        thumbTask: {} as never,
      })
      .mockRejectedValueOnce(
        new Error('upload failed'),
      )

    await expect(
      createListing(input, [
        { processed },
        { processed },
      ]),
    ).rejects.toThrow()

    expect(mockedDeleteImages).toHaveBeenCalledWith([
      MOCK_IMAGE.path,
      MOCK_IMAGE.thumbPath,
    ])
  })

  it('includes subcategory for fashion category', async () => {
    const fashionInput: CreateListingInput = {
      ...input,
      category: 'fashion',
      subcategory: 'women',
      size: 'M',
    }

    await createListing(
      fashionInput,
      [{ processed }],
    )

    const setDocCall = mockedSetDoc.mock.calls[0]

    const data = setDocCall[1] as Record<
      string,
      unknown
    >

    expect(data.subcategory).toBe('women')
    expect(data.size).toBe('M')
  })

  it('names the failed image and keeps the Storage reason in the error', async () => {
    mockedUpload
      .mockResolvedValueOnce({ image: MOCK_IMAGE, mainTask: {} as never, thumbTask: {} as never })
      .mockRejectedValueOnce(new StorageError('Brak uprawnień do tej operacji.', 'storage/unauthorized'))

    await expect(
      createListing(input, [{ processed }, { processed }]),
    ).rejects.toThrow('Nie udało się przesłać zdjęcia 2 z 2. Brak uprawnień do tej operacji.')

    // Permission errors are not re-tried.
    expect(mockedUpload).toHaveBeenCalledTimes(2)
  })

  it('says the save failed when setDoc fails', async () => {
    mockedSetDoc.mockRejectedValueOnce({ code: 'permission-denied' })

    await expect(createListing(input, [{ processed }])).rejects.toThrow(
      'Nie udało się zapisać ogłoszenia. Brak uprawnień do tej operacji.',
    )
  })

  describe('automatic upload re-tries', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it(`re-tries a transient Storage error up to ${MAX_UPLOAD_RETRIES} times`, async () => {
      const transient = new StorageError('Coś poszło nie tak.', 'storage/unknown')
      mockedUpload
        .mockRejectedValueOnce(transient)
        .mockRejectedValueOnce(transient)

      const result = createListing(input, [{ processed }])
      await vi.advanceTimersByTimeAsync(UPLOAD_RETRY_DELAY_MS * 3)

      await expect(result).resolves.toMatchObject({ images: [MOCK_IMAGE] })
      expect(mockedUpload).toHaveBeenCalledTimes(MAX_UPLOAD_RETRIES + 1)
      expect(mockedSetDoc).toHaveBeenCalledTimes(1)
    })

    it('gives up after the re-tries and removes the images uploaded before', async () => {
      const transient = new StorageError('Coś poszło nie tak.', 'storage/unknown')
      mockedUpload
        .mockResolvedValueOnce({ image: MOCK_IMAGE, mainTask: {} as never, thumbTask: {} as never })
        .mockRejectedValue(transient)

      const result = createListing(input, [{ processed }, { processed }])
      const assertion = expect(result).rejects.toThrow('Nie udało się przesłać zdjęcia 2 z 2.')
      await vi.advanceTimersByTimeAsync(UPLOAD_RETRY_DELAY_MS * 3)
      await assertion

      expect(mockedUpload).toHaveBeenCalledTimes(1 + MAX_UPLOAD_RETRIES + 1)
      expect(mockedSetDoc).not.toHaveBeenCalled()
      expect(mockedDeleteImages).toHaveBeenCalledWith([MOCK_IMAGE.path, MOCK_IMAGE.thumbPath])
    })
  })

  describe('cancellation', () => {
    const SECOND_IMAGE = makeImage('img-2')

    it('uploads nothing when cancelled before it starts', async () => {
      const controller = new AbortController()
      controller.abort()

      const result = createListing(input, [{ processed }], undefined, { signal: controller.signal })

      await expect(result).rejects.toBeInstanceOf(ListingCreationCancelledError)
      expect(mockedUpload).not.toHaveBeenCalled()
      expect(mockedSetDoc).not.toHaveBeenCalled()
      expect(mockedDeleteImages).not.toHaveBeenCalled()
    })

    it('stops mid-upload, removes the uploaded files and saves no document', async () => {
      const controller = new AbortController()

      mockedUpload
        .mockResolvedValueOnce({ image: MOCK_IMAGE, mainTask: {} as never, thumbTask: {} as never })
        // The second upload runs until the user cancels, then Storage reports it.
        .mockImplementationOnce(
          (_uid, _listingId, _processed, _onProgress, signal) =>
            new Promise((_resolve, reject) => {
              signal?.addEventListener('abort', () =>
                reject(new StorageError('Przesyłanie zostało anulowane.', 'storage/canceled')),
              )
              controller.abort()
            }),
        )

      const error = await createListing(
        input,
        [{ processed }, { processed }, { processed }],
        undefined,
        { signal: controller.signal },
      ).catch((err: unknown) => err)

      expect(isListingCreationCancelled(error)).toBe(true)
      expect((error as ListingCreationCancelledError).cleanupFailed).toBe(false)
      expect((error as Error).message).toBe('Publikacja została anulowana.')
      expect(mockedUpload).toHaveBeenCalledTimes(2)
      expect(mockedSetDoc).not.toHaveBeenCalled()
      expect(mockedDeleteImages).toHaveBeenCalledWith([MOCK_IMAGE.path, MOCK_IMAGE.thumbPath])
    })

    it('cancels after the last upload but before the save', async () => {
      const controller = new AbortController()

      mockedUpload
        .mockResolvedValueOnce({ image: MOCK_IMAGE, mainTask: {} as never, thumbTask: {} as never })
        .mockImplementationOnce(async () => {
          controller.abort()
          return { image: SECOND_IMAGE, mainTask: {} as never, thumbTask: {} as never }
        })

      await expect(
        createListing(input, [{ processed }, { processed }], undefined, { signal: controller.signal }),
      ).rejects.toBeInstanceOf(ListingCreationCancelledError)

      expect(mockedSetDoc).not.toHaveBeenCalled()
      expect(mockedDeleteImages).toHaveBeenCalledWith([
        MOCK_IMAGE.path,
        MOCK_IMAGE.thumbPath,
        SECOND_IMAGE.path,
        SECOND_IMAGE.thumbPath,
      ])
    })

    it('reports a failed cleanup instead of hiding it', async () => {
      const controller = new AbortController()
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mockedDeleteImages.mockRejectedValueOnce(new Error('offline'))
      mockedUpload.mockImplementationOnce(async () => {
        controller.abort()
        return { image: MOCK_IMAGE, mainTask: {} as never, thumbTask: {} as never }
      })

      const error = await createListing(input, [{ processed }], undefined, {
        signal: controller.signal,
      }).catch((err: unknown) => err)

      expect(isListingCreationCancelled(error)).toBe(true)
      expect((error as ListingCreationCancelledError).cleanupFailed).toBe(true)
      expect((error as Error).message).toContain('nie udało się usunąć części przesłanych zdjęć')
    })

    it('cannot be cancelled once the save has started', async () => {
      const controller = new AbortController()
      const onSaving = vi.fn(() => controller.abort())

      const listing = await createListing(input, [{ processed }], undefined, {
        signal: controller.signal,
        onSaving,
      })

      expect(onSaving).toHaveBeenCalledTimes(1)
      expect(onSaving.mock.invocationCallOrder[0]).toBeLessThan(
        mockedSetDoc.mock.invocationCallOrder[0],
      )
      expect(listing.images).toEqual([MOCK_IMAGE])
      expect(mockedDeleteImages).not.toHaveBeenCalled()
    })

    it('does not re-try an upload that was cancelled', async () => {
      const controller = new AbortController()
      mockedUpload.mockImplementationOnce(async () => {
        controller.abort()
        throw new StorageError('Przesyłanie zostało anulowane.', 'storage/canceled')
      })

      await expect(
        createListing(input, [{ processed }], undefined, { signal: controller.signal }),
      ).rejects.toBeInstanceOf(ListingCreationCancelledError)

      expect(mockedUpload).toHaveBeenCalledTimes(1)
    })
  })
})

// ── updateListing ──────────────────────────────────────────────

describe('updateListing', () => {
  const input = {
    title: 'Updated',
    description: 'Updated desc here',
    price: 30,
    category: 'electronics',
    condition: 'good',
  }

  const existingImage = makeImage('existing')
  const removedImage = makeImage('old')
  const newImage = makeImage('new-img')

  const existingData: Record<string, unknown> = {
    ...VALID_DATA,
    images: [
      existingImage,
      removedImage,
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()

    mockedGetDoc.mockReset()
    mockedUpdateDoc.mockReset()
    mockedUpload.mockReset()
    mockedDeleteImages.mockReset()
    mockedDeleteFolder.mockReset()

    mockedGetDoc.mockResolvedValue(
      firestoreDoc(
        'listing-1',
        existingData,
      ) as never,
    )

    mockedUpdateDoc.mockResolvedValue(undefined)

    mockedUpload.mockResolvedValue({
      image: newImage,
      mainTask: {} as never,
      thumbTask: {} as never,
    })

    mockedDeleteImages.mockResolvedValue(undefined)
    mockedDeleteFolder.mockResolvedValue(undefined)
  })

  it('uploads new images, updates doc, then deletes removed images', async () => {
    mockedGetDoc
      .mockResolvedValueOnce(
        firestoreDoc(
          'listing-1',
          existingData,
        ) as never,
      )
      .mockResolvedValueOnce(
        firestoreDoc('listing-1', {
          ...existingData,
          ...input,
          images: [
            existingImage,
            newImage,
          ],
        }) as never,
      )

    const changes: ImageChanges = {
      kept: [existingImage],
      added: [
        { processed: {} as never },
      ],
      removed: [removedImage],
    }

    const result = await updateListing(
      'listing-1',
      input,
      changes,
    )

    expect(mockedUpload).toHaveBeenCalledTimes(1)
    expect(mockedUpdateDoc).toHaveBeenCalledTimes(1)
    expect(mockedDeleteFolder).toHaveBeenCalledTimes(1)

    expect(
      mockedUpload.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockedUpdateDoc.mock.invocationCallOrder[0],
    )

    expect(
      mockedUpdateDoc.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockedDeleteFolder.mock.invocationCallOrder[0],
    )

    expect(mockedDeleteFolder).toHaveBeenCalledWith([
      removedImage,
    ])

    expect(result.title).toBe('Updated')
  })

  it('saves the words of the new title and description (Issue #84)', async () => {
    await updateListing('listing-1', input, { kept: [existingImage, removedImage], added: [], removed: [] })

    const saved = mockedUpdateDoc.mock.calls[0][1] as unknown as Record<string, unknown>
    expect(saved.searchTokens).toEqual(searchTokens(input.title, input.description))
  })

  it('cleans up new uploads if updateDoc fails', async () => {
    mockedUpdateDoc.mockRejectedValueOnce({
      code: 'permission-denied',
    })

    const changes: ImageChanges = {
      kept: [
        existingImage,
        removedImage,
      ],
      added: [
        { processed: {} as never },
      ],
      removed: [],
    }

    await expect(
      updateListing(
        'listing-1',
        input,
        changes,
      ),
    ).rejects.toThrow()

    expect(mockedUpload).toHaveBeenCalledTimes(1)
    expect(mockedUpdateDoc).toHaveBeenCalledTimes(1)

    expect(mockedDeleteImages).toHaveBeenCalledWith([
      newImage.path,
      newImage.thumbPath,
    ])

    expect(mockedDeleteFolder).not.toHaveBeenCalled()
  })

  it('throws if listing not found', async () => {
    mockedGetDoc.mockResolvedValueOnce(
      emptyDoc() as never,
    )

    const changes: ImageChanges = {
      kept: [],
      added: [],
      removed: [],
    }

    await expect(
      updateListing(
        'missing',
        input,
        changes,
      ),
    ).rejects.toThrow(
      'Ogłoszenie nie zostało znalezione',
    )

    expect(mockedUpload).not.toHaveBeenCalled()
    expect(mockedUpdateDoc).not.toHaveBeenCalled()
  })

  function savedImages(): unknown {
    const data = mockedUpdateDoc.mock.calls[0][1] as unknown as Record<string, unknown>
    return data.images
  }

  function uploadsInSequence(...images: ListingImage[]): void {
    for (const image of images) {
      mockedUpload.mockResolvedValueOnce({
        image,
        mainTask: {} as never,
        thumbTask: {} as never,
      })
    }
  }

  it('saves photos in the order from the form, a new photo first as the main one', async () => {
    const firstNew = makeImage('new-a')
    const secondNew = makeImage('new-b')
    uploadsInSequence(firstNew, secondNew)

    await updateListing('listing-1', input, {
      kept: [existingImage, removedImage],
      added: [{ processed: {} as never }, { processed: {} as never }],
      removed: [],
      order: [
        { kind: 'added', index: 1 },
        { kind: 'kept', id: removedImage.id },
        { kind: 'added', index: 0 },
        { kind: 'kept', id: existingImage.id },
      ],
    })

    expect(savedImages()).toEqual([secondNew, removedImage, firstNew, existingImage])
  })

  it('keeps kept photos first and new ones after them without an order', async () => {
    await updateListing('listing-1', input, {
      kept: [removedImage, existingImage],
      added: [{ processed: {} as never }],
      removed: [],
    })

    expect(savedImages()).toEqual([removedImage, existingImage, newImage])
  })

  it.each([
    ['skips a kept photo', [{ kind: 'added', index: 0 }]],
    ['repeats a kept photo', [
      { kind: 'kept', id: 'existing' },
      { kind: 'kept', id: 'existing' },
      { kind: 'added', index: 0 },
    ]],
    ['names a photo that is not kept', [
      { kind: 'kept', id: 'old' },
      { kind: 'added', index: 0 },
    ]],
    ['points past the new photos', [
      { kind: 'kept', id: 'existing' },
      { kind: 'added', index: 1 },
    ]],
    ['skips a new photo', [{ kind: 'kept', id: 'existing' }]],
  ] as const)('rejects an order that %s, before any upload', async (_name, order) => {
    await expect(
      updateListing('listing-1', input, {
        kept: [existingImage],
        added: [{ processed: {} as never }],
        removed: [removedImage],
        order: [...order],
      }),
    ).rejects.toThrow('Kolejność zdjęć jest nieprawidłowa.')

    expect(mockedUpload).not.toHaveBeenCalled()
    expect(mockedUpdateDoc).not.toHaveBeenCalled()
  })

  // The form was opened before the photos changed elsewhere (another tab or device).
  it.each([
    ['a stored photo the form does not know', { kept: [existingImage], removed: [] }],
    ['a photo the stored listing no longer has', {
      kept: [existingImage, makeImage('gone')],
      removed: [removedImage],
    }],
  ])('asks to reload the page for %s, before any upload', async (_name, photos) => {
    await expect(
      updateListing('listing-1', input, { ...photos, added: [{ processed: {} as never }] }),
    ).rejects.toThrow(/Odśwież stronę/)

    expect(mockedUpload).not.toHaveBeenCalled()
    expect(mockedUpdateDoc).not.toHaveBeenCalled()
  })

  it('re-tries a transient upload error while editing', async () => {
    vi.useFakeTimers()

    try {
      mockedUpload.mockRejectedValueOnce(
        new StorageError('Brak połączenia.', 'storage/retry-limit-exceeded'),
      )

      const pending = updateListing('listing-1', input, {
        kept: [existingImage],
        added: [{ processed: {} as never }],
        removed: [removedImage],
      })

      await vi.advanceTimersByTimeAsync(UPLOAD_RETRY_DELAY_MS)
      await pending

      expect(mockedUpload).toHaveBeenCalledTimes(2)
      expect(mockedUpdateDoc).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('names the photo that failed and leaves the document untouched', async () => {
    const uploaded = makeImage('new-a')
    uploadsInSequence(uploaded)
    mockedUpload.mockRejectedValueOnce(
      new StorageError('Brak uprawnień.', 'storage/unauthorized'),
    )

    await expect(
      updateListing('listing-1', input, {
        kept: [existingImage],
        added: [{ processed: {} as never }, { processed: {} as never }],
        removed: [removedImage],
      }),
    ).rejects.toThrow('Nie udało się przesłać zdjęcia 2 z 2.')

    expect(mockedUpdateDoc).not.toHaveBeenCalled()
    expect(mockedDeleteFolder).not.toHaveBeenCalled()
    expect(mockedDeleteImages).toHaveBeenCalledWith([uploaded.path, uploaded.thumbPath])
  })
})

// ── setListingSold ─────────────────────────────────────────────

describe('setListingSold', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Resetujemy tylko updateDoc,
    // a nie wszystkie mocki Firebase.
    mockedUpdateDoc.mockReset()
  })

  it('updates isSold and updatedAt', async () => {
    mockedUpdateDoc.mockResolvedValueOnce(undefined)

    await setListingSold('listing-1', true)

    expect(mockedUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        isSold: true,
        updatedAt: expect.anything(),
      }),
    )
  })

  it('allows toggling back to false', async () => {
    mockedUpdateDoc.mockResolvedValueOnce(undefined)

    await setListingSold('listing-1', false)

    expect(mockedUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        isSold: false,
      }),
    )
  })

  it('throws ListingError on failure', async () => {
    mockedUpdateDoc.mockRejectedValueOnce({
      code: 'permission-denied',
    })

    await expect(
      setListingSold('id', true),
    ).rejects.toThrow(
      'Brak uprawnień',
    )
  })
})

// ── deleteListing ──────────────────────────────────────────────

describe('deleteListing', () => {
  const listing: Listing = {
    id: 'listing-1',
    userId: 'user-1',
    title: 'Test',
    description: 'Test desc',
    price: 10,
    category: 'electronics',
    condition: 'new',
    images: [MOCK_IMAGE],
    isSold: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }

  beforeEach(() => {
    vi.clearAllMocks()

    mockedGetDoc.mockReset()
    mockedDeleteDoc.mockReset()
    mockedDeleteFolder.mockReset()

    mockedGetDoc.mockResolvedValue(firestoreDoc('listing-1', VALID_DATA) as never)
  })

  it('deletes the photos of the stored document, also ones the page does not know', async () => {
    // Edited in another tab: a photo was replaced after this page loaded.
    const addedElsewhere = makeImage('img-new')
    const removedElsewhere = makeImage('img-old')
    mockedGetDoc.mockResolvedValueOnce(
      firestoreDoc('listing-1', { ...VALID_DATA, images: [MOCK_IMAGE, addedElsewhere] }) as never,
    )
    mockedDeleteDoc.mockResolvedValueOnce(undefined)
    mockedDeleteFolder.mockResolvedValueOnce(undefined)

    await deleteListing({ ...listing, images: [MOCK_IMAGE, removedElsewhere] })

    expect(mockedDeleteFolder).toHaveBeenCalledWith([MOCK_IMAGE, addedElsewhere, removedElsewhere])
    expect(mockedGetDoc.mock.invocationCallOrder[0]).toBeLessThan(
      mockedDeleteDoc.mock.invocationCallOrder[0],
    )
  })

  it('deletes nothing when the stored document cannot be read', async () => {
    mockedGetDoc.mockReset()
    mockedGetDoc.mockRejectedValueOnce({ code: 'unavailable' })

    await expect(deleteListing(listing)).rejects.toThrow()

    expect(mockedDeleteDoc).not.toHaveBeenCalled()
    expect(mockedDeleteFolder).not.toHaveBeenCalled()
  })

  it('deletes nothing when a stored photo does not belong to the listing', async () => {
    const foreign = { ...makeImage('img-x'), path: 'users/user-2/listings/listing-9/img-x.webp' }
    mockedGetDoc.mockResolvedValueOnce(
      firestoreDoc('listing-1', { ...VALID_DATA, images: [foreign] }) as never,
    )

    await expect(deleteListing(listing)).rejects.toThrow()

    expect(mockedDeleteDoc).not.toHaveBeenCalled()
    expect(mockedDeleteFolder).not.toHaveBeenCalled()
  })

  it('treats a document deleted meanwhile as deleted and cleans up the known photos', async () => {
    mockedGetDoc.mockResolvedValueOnce(emptyDoc() as never)
    mockedDeleteFolder.mockResolvedValueOnce(undefined)

    await expect(deleteListing(listing)).resolves.toBeUndefined()

    expect(mockedDeleteDoc).not.toHaveBeenCalled()
    expect(mockedDeleteFolder).toHaveBeenCalledWith([MOCK_IMAGE])
  })

  it('deletes document then deletes files', async () => {
    mockedDeleteDoc.mockResolvedValueOnce(undefined)
    mockedDeleteFolder.mockResolvedValueOnce(undefined)

    await deleteListing(listing)

    expect(mockedDeleteDoc).toHaveBeenCalledTimes(1)
    expect(mockedDeleteFolder).toHaveBeenCalledTimes(1)

    expect(
      mockedDeleteDoc.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockedDeleteFolder.mock.invocationCallOrder[0],
    )
  })

  it('throws if deleteDoc fails (no files deleted)', async () => {
    mockedDeleteDoc.mockRejectedValueOnce({
      code: 'permission-denied',
    })

    await expect(
      deleteListing(listing),
    ).rejects.toThrow(
      'Brak uprawnień',
    )

    expect(mockedDeleteFolder).not.toHaveBeenCalled()
  })

  it('retries file deletion up to 2 times', async () => {
    mockedDeleteDoc.mockResolvedValueOnce(undefined)

    mockedDeleteFolder
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(undefined)

    await deleteListing(listing)

    expect(mockedDeleteFolder).toHaveBeenCalledTimes(3)
  })

  it('throws after exhausting retries for file deletion', async () => {
    mockedDeleteDoc.mockResolvedValueOnce(undefined)

    mockedDeleteFolder.mockRejectedValue(
      new Error('persistent failure'),
    )

    const consoleSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {})

    try {
      await expect(
        deleteListing(listing),
      ).rejects.toThrow(
        'Ogłoszenie zostało usunięte, ale nie udało się usunąć jego zdjęć.',
      )

      expect(mockedDeleteFolder).toHaveBeenCalledTimes(3)
      expect(consoleSpy).toHaveBeenCalled()
    } finally {
      consoleSpy.mockRestore()
    }
  })
})

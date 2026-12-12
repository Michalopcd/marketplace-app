
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import type { Listing, ListingImage } from '../types/listing'
import {
  createListing,
  deleteListing,
  getListing,
  getListings,
  getUserListings,
  setListingSold,
  updateListing,
  type CreateListingInput,
  type ImageChanges,
} from './listingsService'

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
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),

    query: vi.fn((...args: unknown[]) => args),
    where: vi.fn(),

    serverTimestamp,
    deleteField,

    __mockTimestamp: mockTimestamp,
  }
})

vi.mock('./firebase', () => ({
  getFirebaseDb: vi.fn(() => ({})),
}))

vi.mock('./storageService', () => ({
  uploadListingImage: vi.fn(),
  deleteListingImages: vi.fn(),
  deleteListingFolder: vi.fn(),
}))

vi.mock('./imageService', () => ({}))

const firestore = await import('firebase/firestore')

const {
  uploadListingImage,
  deleteListingImages,
  deleteListingFolder,
} = await import('./storageService')

const mockedGetDoc = vi.mocked(firestore.getDoc)
const mockedGetDocs = vi.mocked(firestore.getDocs)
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

// ── getListings ────────────────────────────────────────────────

describe('getListings (mock)', () => {
  it('resolves with all mock listings', async () => {
    const listings = await getListings(0)

    expect(listings).toEqual(mockListings)
  })

  it('returns a copy so callers cannot mutate the mock source', async () => {
    const listings = await getListings(0)

    listings[0].title = 'Changed'
    listings.pop()

    expect(mockListings[0].title).not.toBe('Changed')

    expect(await getListings(0)).toHaveLength(
      mockListings.length,
    )
  })

  it('returns a deep copy of mock listings', async () => {
    const listings = await getListings(0)
    const originalUrl = mockListings[0].images[0]?.url

    listings[0].images[0] = {
      id: 'x',
      path: 'x',
      thumbPath: 'x',
      url: 'changed.jpg',
      thumbUrl: 'changed.jpg',
      width: 1,
      height: 1,
    }

    expect(mockListings[0].images[0]?.url).toBe(
      originalUrl,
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

    mockedDeleteDoc.mockReset()
    mockedDeleteFolder.mockReset()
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

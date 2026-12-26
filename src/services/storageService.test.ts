
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  deleteObject,
  getDownloadURL,
  uploadBytesResumable,
} from 'firebase/storage'
import type { ListingImage } from '../types/listing'
import type { ProcessedImage } from './imageService'

vi.mock('firebase/storage', () => ({
  deleteObject: vi.fn(),
  getDownloadURL: vi.fn(),
  ref: vi.fn((_storage: unknown, path: string) => ({
    fullPath: path,
  })),
  uploadBytesResumable: vi.fn(),
}))

vi.mock('./firebaseStorage', () => ({
  getFirebaseStorage: vi.fn(() => ({})),
}))

const mockDeleteObject = vi.mocked(deleteObject)
const mockGetDownloadURL = vi.mocked(getDownloadURL)
const mockUploadBytesResumable = vi.mocked(uploadBytesResumable)

const UID = 'user1'
const LISTING_ID = 'listing1'
const IMAGE_ID = 'test-uuid-1234'

const MAIN_PATH =
  `users/${UID}/listings/${LISTING_ID}/${IMAGE_ID}.webp`

const THUMB_PATH =
  `users/${UID}/listings/${LISTING_ID}/${IMAGE_ID}_thumb.webp`

function setupMockUploadTask(
  url: string,
  shouldFail = false,
  errorCode = 'storage/unauthorized',
) {
  const task = {
    on: vi.fn((
      _event: string,
      progress: (snapshot: {
        bytesTransferred: number
        totalBytes: number
      }) => void,
      error: (error: { code: string }) => void,
      complete: () => void,
    ) => {
      if (shouldFail) {
        error({ code: errorCode })
        return
      }

      progress({
        bytesTransferred: 50,
        totalBytes: 100,
      })

      progress({
        bytesTransferred: 100,
        totalBytes: 100,
      })

      complete()
    }),
    // Like the SDK: cancelling a finished task does nothing.
    cancel: vi.fn(() => false),
    snapshot: {
      ref: {
        fullPath: 'test-path',
      },
    },
  }

  mockUploadBytesResumable.mockReturnValueOnce(task as never)

  if (!shouldFail) {
    mockGetDownloadURL.mockResolvedValueOnce(url)
  }

  return task
}

function makeProcessedImage(): ProcessedImage {
  return {
    main: new Blob(['main-data'], {
      type: 'image/webp',
    }),
    thumb: new Blob(['thumb-data'], {
      type: 'image/webp',
    }),
    width: 1200,
    height: 900,
    mimeType: 'image/webp',
    extension: 'webp',
  }
}

function makeListingImage(
  id: string,
  uid = UID,
  listingId = LISTING_ID,
): ListingImage {
  return {
    id,
    path: `users/${uid}/listings/${listingId}/${id}.webp`,
    thumbPath: `users/${uid}/listings/${listingId}/${id}_thumb.webp`,
    url: `https://storage.example.com/${id}.webp`,
    thumbUrl: `https://storage.example.com/${id}_thumb.webp`,
    width: 1200,
    height: 900,
  }
}

const loadStorageService = () => import('./storageService')

beforeEach(() => {
  vi.resetAllMocks()

  vi.stubGlobal('crypto', {
    randomUUID: () => IMAGE_ID,
  })

  mockDeleteObject.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** An upload task that never finishes by itself: `cancel()` reports `storage/canceled`. */
function setupPendingUploadTask() {
  let fail: ((error: { code: string }) => void) | null = null

  const task = {
    on: vi.fn((
      _event: string,
      _progress: unknown,
      error: (error: { code: string }) => void,
    ) => {
      fail = error
    }),
    cancel: vi.fn(() => {
      fail?.({ code: 'storage/canceled' })
      return true
    }),
    snapshot: { ref: { fullPath: 'test-path' } },
  }

  mockUploadBytesResumable.mockReturnValueOnce(task as never)

  return task
}

describe('uploadListingImage cancellation', () => {
  it('cancels the running upload task on abort and removes its file', async () => {
    const task = setupPendingUploadTask()
    const controller = new AbortController()

    const { uploadListingImage } = await loadStorageService()

    const upload = uploadListingImage(
      UID,
      LISTING_ID,
      makeProcessedImage(),
      undefined,
      controller.signal,
    )

    await vi.waitFor(() => expect(task.on).toHaveBeenCalled())
    controller.abort()

    await expect(upload).rejects.toMatchObject({ code: 'storage/canceled' })
    expect(task.cancel).toHaveBeenCalledTimes(1)
    expect(mockDeleteObject).toHaveBeenCalledWith(
      expect.objectContaining({ fullPath: MAIN_PATH }),
    )
  })

  it('does not start the thumbnail upload after an abort and removes the main file', async () => {
    const controller = new AbortController()
    setupMockUploadTask('https://storage.test/main.webp')
    mockGetDownloadURL.mockReset()
    mockGetDownloadURL.mockImplementationOnce(async () => {
      controller.abort()
      return 'https://storage.test/main.webp'
    })

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(UID, LISTING_ID, makeProcessedImage(), undefined, controller.signal),
    ).rejects.toMatchObject({ code: 'storage/canceled' })

    expect(mockUploadBytesResumable).toHaveBeenCalledTimes(1)
    expect(mockDeleteObject).toHaveBeenCalledWith(
      expect.objectContaining({ fullPath: MAIN_PATH }),
    )
  })

  it('does not upload anything when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(UID, LISTING_ID, makeProcessedImage(), undefined, controller.signal),
    ).rejects.toMatchObject({ code: 'storage/canceled' })

    expect(mockUploadBytesResumable).not.toHaveBeenCalled()
  })
})

describe('uploadListingImage', () => {
  it('uploads main and thumb, returns ListingImage', async () => {
    setupMockUploadTask('https://storage.test/main.webp')
    setupMockUploadTask('https://storage.test/thumb.webp')

    const { uploadListingImage } = await loadStorageService()

    const result = await uploadListingImage(
      UID,
      LISTING_ID,
      makeProcessedImage(),
    )

    expect(result.image).toEqual({
      id: IMAGE_ID,
      path: MAIN_PATH,
      thumbPath: THUMB_PATH,
      url: 'https://storage.test/main.webp',
      thumbUrl: 'https://storage.test/thumb.webp',
      width: 1200,
      height: 900,
    })

    expect(result.mainTask).toBeDefined()
    expect(result.thumbTask).toBeDefined()
    expect(mockUploadBytesResumable).toHaveBeenCalledTimes(2)
  })

  it('reports progress during upload', async () => {
    setupMockUploadTask('https://storage.test/main.webp')
    setupMockUploadTask('https://storage.test/thumb.webp')

    const onProgress = vi.fn()

    const { uploadListingImage } = await loadStorageService()

    await uploadListingImage(
      UID,
      LISTING_ID,
      makeProcessedImage(),
      onProgress,
    )

    const progressValues = onProgress.mock.calls.map(
  (call) => Number(call[0]),
)

    expect(progressValues.length).toBeGreaterThan(0)
    expect(progressValues.at(-1)).toBe(100)
    expect(progressValues.slice(0, -1)).not.toContain(100)

    for (let i = 1; i < progressValues.length; i++) {
      expect(progressValues[i]).toBeGreaterThanOrEqual(
        progressValues[i - 1],
      )
    }

    for (const value of progressValues) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(100)
    }
  })

  it('cleans up both files when thumb upload fails', async () => {
    setupMockUploadTask('https://storage.test/main.webp')
    setupMockUploadTask('', true, 'storage/unauthorized')

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        UID,
        LISTING_ID,
        makeProcessedImage(),
      ),
    ).rejects.toThrow('Brak uprawnień')

    expect(mockDeleteObject).toHaveBeenCalledTimes(2)

    expect(mockDeleteObject).toHaveBeenCalledWith(
      expect.objectContaining({
        fullPath: MAIN_PATH,
      }),
    )

    expect(mockDeleteObject).toHaveBeenCalledWith(
      expect.objectContaining({
        fullPath: THUMB_PATH,
      }),
    )
  })

  it('handles main upload failure', async () => {
    setupMockUploadTask('', true, 'storage/unauthorized')

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        UID,
        LISTING_ID,
        makeProcessedImage(),
      ),
    ).rejects.toThrow('Brak uprawnień')

    expect(mockDeleteObject).toHaveBeenCalledWith(
      expect.objectContaining({
        fullPath: MAIN_PATH,
      }),
    )
  })

  it('cleans up main file when its download URL fails', async () => {
    setupMockUploadTask('https://storage.test/main.webp')

    mockGetDownloadURL.mockReset()
    mockGetDownloadURL.mockRejectedValueOnce({
      code: 'storage/unauthorized',
    })

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        UID,
        LISTING_ID,
        makeProcessedImage(),
      ),
    ).rejects.toThrow()

    expect(mockDeleteObject).toHaveBeenCalledWith(
      expect.objectContaining({
        fullPath: MAIN_PATH,
      }),
    )

    expect(mockUploadBytesResumable).toHaveBeenCalledTimes(1)
  })

  it('cleans up both files when thumb download URL fails', async () => {
    setupMockUploadTask('https://storage.test/main.webp')
    setupMockUploadTask('https://storage.test/thumb.webp')

    mockGetDownloadURL.mockReset()
    mockGetDownloadURL
      .mockResolvedValueOnce('https://storage.test/main.webp')
      .mockRejectedValueOnce({
        code: 'storage/unauthorized',
      })

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        UID,
        LISTING_ID,
        makeProcessedImage(),
      ),
    ).rejects.toThrow()

    expect(mockDeleteObject).toHaveBeenCalledTimes(2)
  })

  it('reports cleanup failure instead of hiding it', async () => {
    setupMockUploadTask('https://storage.test/main.webp')
    setupMockUploadTask('', true, 'storage/unauthorized')

    mockDeleteObject.mockRejectedValue({
      code: 'storage/unauthorized',
    })

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        UID,
        LISTING_ID,
        makeProcessedImage(),
      ),
    ).rejects.toThrow(
      'Nie udało się również usunąć',
    )

    expect(mockDeleteObject).toHaveBeenCalledTimes(2)
  })

  it('uses the correct contentType for WebP', async () => {
    setupMockUploadTask('https://storage.test/main.webp')
    setupMockUploadTask('https://storage.test/thumb.webp')

    const { uploadListingImage } = await loadStorageService()

    await uploadListingImage(
      UID,
      LISTING_ID,
      makeProcessedImage(),
    )

    for (const call of mockUploadBytesResumable.mock.calls) {
      expect(call[2]).toEqual(
        expect.objectContaining({
          contentType: 'image/webp',
        }),
      )
    }
  })

  it('uses the correct contentType for JPEG', async () => {
    setupMockUploadTask('https://storage.test/main.jpg')
    setupMockUploadTask('https://storage.test/thumb.jpg')

    const processed: ProcessedImage = {
      ...makeProcessedImage(),
      main: new Blob(['main'], {
        type: 'image/jpeg',
      }),
      thumb: new Blob(['thumb'], {
        type: 'image/jpeg',
      }),
      mimeType: 'image/jpeg',
      extension: 'jpg',
    }

    const { uploadListingImage } = await loadStorageService()

    const result = await uploadListingImage(
      UID,
      LISTING_ID,
      processed,
    )

    expect(result.image.path).toMatch(/\.jpg$/)
    expect(result.image.thumbPath).toMatch(/_thumb\.jpg$/)

    for (const call of mockUploadBytesResumable.mock.calls) {
      expect(call[2]).toEqual(
        expect.objectContaining({
          contentType: 'image/jpeg',
        }),
      )
    }
  })

  it('rejects invalid identifiers before upload', async () => {
    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        'user/other',
        LISTING_ID,
        makeProcessedImage(),
      ),
    ).rejects.toThrow('Nieprawidłowy identyfikator')

    await expect(
      uploadListingImage(
        UID,
        '../listing2',
        makeProcessedImage(),
      ),
    ).rejects.toThrow('Nieprawidłowy identyfikator')

    expect(mockUploadBytesResumable).not.toHaveBeenCalled()
  })

  it('rejects mismatched processed image MIME', async () => {
    const processed: ProcessedImage = {
      ...makeProcessedImage(),
      extension: 'jpg',
    }

    const { uploadListingImage } = await loadStorageService()

    await expect(
      uploadListingImage(
        UID,
        LISTING_ID,
        processed,
      ),
    ).rejects.toThrow('Nieprawidłowy format')

    expect(mockUploadBytesResumable).not.toHaveBeenCalled()
  })
})

describe('deleteListingImages', () => {
  it('deletes all given paths', async () => {
    const paths = [
      MAIN_PATH,
      THUMB_PATH,
    ]

    const { deleteListingImages } = await loadStorageService()

    await deleteListingImages(paths)

    expect(mockDeleteObject).toHaveBeenCalledTimes(2)
  })

  it('treats object-not-found as success', async () => {
    mockDeleteObject.mockRejectedValue({
      code: 'storage/object-not-found',
    })

    const { deleteListingImages } = await loadStorageService()

    await expect(
      deleteListingImages([
        'users/user1/listings/listing1/gone.webp',
      ]),
    ).resolves.toBeUndefined()

    expect(mockDeleteObject).toHaveBeenCalledOnce()
  })

  it('throws on unauthorized error', async () => {
    mockDeleteObject.mockRejectedValue({
      code: 'storage/unauthorized',
    })

    const { deleteListingImages } = await loadStorageService()

    await expect(
      deleteListingImages([
        'users/user1/listings/listing1/file.webp',
      ]),
    ).rejects.toThrow('Brak uprawnień')

    expect(mockDeleteObject).toHaveBeenCalledOnce()
  })

  it('handles empty path array', async () => {
    const { deleteListingImages } = await loadStorageService()

    await expect(
      deleteListingImages([]),
    ).resolves.toBeUndefined()

    expect(mockDeleteObject).not.toHaveBeenCalled()
  })

  it('rejects invalid Storage paths', async () => {
    const { deleteListingImages } = await loadStorageService()

    await expect(
      deleteListingImages(['file.webp']),
    ).rejects.toThrow('Nieprawidłowa ścieżka')

    await expect(
      deleteListingImages([
        'users/user1/listings/../secret.webp',
      ]),
    ).rejects.toThrow('Nieprawidłowa ścieżka')

    expect(mockDeleteObject).not.toHaveBeenCalled()
  })

  it('rejects files from different listings', async () => {
    const { deleteListingImages } = await loadStorageService()

    await expect(
      deleteListingImages([
        'users/user1/listings/listing1/img1.webp',
        'users/user1/listings/listing2/img2.webp',
      ]),
    ).rejects.toThrow(
      'Nie można usuwać plików z różnych ogłoszeń',
    )

    expect(mockDeleteObject).not.toHaveBeenCalled()
  })

  it('does not delete the same path twice', async () => {
    const { deleteListingImages } = await loadStorageService()

    await deleteListingImages([
      MAIN_PATH,
      MAIN_PATH,
      THUMB_PATH,
    ])

    expect(mockDeleteObject).toHaveBeenCalledTimes(2)
  })
})

describe('deleteListingFolder', () => {
  it('collects paths from images and deletes them', async () => {
    const images = [
      makeListingImage('img1'),
      makeListingImage('img2'),
    ]

    const { deleteListingFolder } = await loadStorageService()

    await deleteListingFolder(images)

    expect(mockDeleteObject).toHaveBeenCalledTimes(4)

    const deletedPaths = mockDeleteObject.mock.calls.map(
      ([storageRef]) => storageRef.fullPath,
    )

    expect(deletedPaths).toEqual(
      expect.arrayContaining([
        'users/user1/listings/listing1/img1.webp',
        'users/user1/listings/listing1/img1_thumb.webp',
        'users/user1/listings/listing1/img2.webp',
        'users/user1/listings/listing1/img2_thumb.webp',
      ]),
    )
  })

  it('handles empty images array', async () => {
    const { deleteListingFolder } = await loadStorageService()

    await expect(
      deleteListingFolder([]),
    ).resolves.toBeUndefined()

    expect(mockDeleteObject).not.toHaveBeenCalled()
  })

  it('rejects images from different listings', async () => {
    const images = [
      makeListingImage('img1', 'user1', 'listing1'),
      makeListingImage('img2', 'user1', 'listing2'),
    ]

    const { deleteListingFolder } = await loadStorageService()

    await expect(
      deleteListingFolder(images),
    ).rejects.toThrow(
      'Zdjęcie nie należy do wskazanego ogłoszenia',
    )

    expect(mockDeleteObject).not.toHaveBeenCalled()
  })

  it('rejects mismatched thumbnail paths', async () => {
    const image = makeListingImage('img1')

    image.thumbPath =
      'users/user1/listings/listing1/other_thumb.webp'

    const { deleteListingFolder } = await loadStorageService()

    await expect(
      deleteListingFolder([image]),
    ).rejects.toThrow(
      'Nieprawidłowa ścieżka miniaturki',
    )

    expect(mockDeleteObject).not.toHaveBeenCalled()
  })
})

   
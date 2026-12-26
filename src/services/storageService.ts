
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage'
import type { ListingImage } from '../types/listing'
import { MAX_OUTPUT_FILE_SIZE } from '../utils/imageSize'
import {
  isObjectNotFound,
  StorageError,
  STORAGE_ERROR_MESSAGES,
  toStorageError,
} from '../utils/storageErrors'
import { getFirebaseStorage } from './firebaseStorage'
import type { ProcessedImage } from './imageService'

export type UploadProgress = (percent: number) => void

export interface UploadListingImageResult {
  image: ListingImage
  mainTask: UploadTask
  thumbTask: UploadTask
}

type ImageExtension = 'webp' | 'jpg'

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/

const STORAGE_PATH_PATTERN =
  /^users\/([a-zA-Z0-9_-]+)\/listings\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+?)(_thumb)?\.(webp|jpg)$/

function validateId(value: string, field: string): void {
  if (!ID_PATTERN.test(value)) {
    throw new Error(`Nieprawidłowy identyfikator: ${field}.`)
  }
}

function validateStoragePath(path: string): void {
  if (!STORAGE_PATH_PATTERN.test(path)) {
    throw new Error('Nieprawidłowa ścieżka pliku w Storage.')
  }
}

function storagePath(
  uid: string,
  listingId: string,
  imageId: string,
  ext: ImageExtension,
): string {
  return `users/${uid}/listings/${listingId}/${imageId}.${ext}`
}

function thumbStoragePath(
  uid: string,
  listingId: string,
  imageId: string,
  ext: ImageExtension,
): string {
  return `users/${uid}/listings/${listingId}/${imageId}_thumb.${ext}`
}

function validateProcessedImage(
  processed: ProcessedImage,
): void {
  const validFormat =
    (processed.mimeType === 'image/webp' &&
      processed.extension === 'webp') ||
    (processed.mimeType === 'image/jpeg' &&
      processed.extension === 'jpg')

  if (!validFormat) {
    throw new Error('Nieprawidłowy format przetworzonego zdjęcia.')
  }

  for (const blob of [processed.main, processed.thumb]) {
    if (
      blob.type !== processed.mimeType ||
      blob.size === 0 ||
      blob.size >= MAX_OUTPUT_FILE_SIZE
    ) {
      throw new Error(
        'Przetworzone zdjęcie ma nieprawidłowy format lub rozmiar.',
      )
    }
  }

  if (
    !Number.isInteger(processed.width) ||
    !Number.isInteger(processed.height) ||
    processed.width <= 0 ||
    processed.height <= 0
  ) {
    throw new Error('Nieprawidłowe wymiary zdjęcia.')
  }
}

function canceledError(): StorageError {
  return new StorageError(STORAGE_ERROR_MESSAGES.canceled, 'storage/canceled')
}

/** Shared with other services in `src/services/` (avatars, Issue #56); not for components. */
export function uploadBlob(
  path: string,
  blob: Blob,
  contentType: string,
  onProgress?: UploadProgress,
  signal?: AbortSignal,
): Promise<{ downloadUrl: string; task: UploadTask }> {
  if (signal?.aborted) {
    return Promise.reject(canceledError())
  }

  const storage = getFirebaseStorage()
  const storageRef = ref(storage, path)

  const task = uploadBytesResumable(storageRef, blob, {
    contentType,
    cacheControl: 'public, max-age=31536000',
  })

  // Aborting cancels the running task; the SDK then reports `storage/canceled`
  // through the error callback below.
  const cancelTask = () => {
    task.cancel()
  }

  signal?.addEventListener('abort', cancelTask, { once: true })

  return new Promise<{ downloadUrl: string; task: UploadTask }>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        if (onProgress && snapshot.totalBytes > 0) {
          const percent =
            (snapshot.bytesTransferred / snapshot.totalBytes) * 100

          onProgress(Math.min(100, Math.max(0, percent)))
        }
      },
      (error) => {
        reject(toStorageError(error))
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref)

          resolve({
            downloadUrl,
            task,
          })
        } catch (error) {
          reject(toStorageError(error))
        }
      },
    )
  }).finally(() => {
    signal?.removeEventListener('abort', cancelTask)
  })
}

/**
 * Usuwa plik.
 * Brak pliku jest traktowany jako sukces.
 * Pozostałe błędy są przekazywane dalej.
 */
export async function deleteFile(path: string): Promise<void> {
  const storage = getFirebaseStorage()

  try {
    await deleteObject(ref(storage, path))
  } catch (error) {
    if (isObjectNotFound(error)) {
      return
    }

    throw toStorageError(error)
  }
}

/**
 * Próbuje usunąć wszystkie podane pliki.
 * Nie przerywa usuwania po pierwszym błędzie.
 */
async function cleanupFiles(
  paths: string[],
): Promise<Error[]> {
  const results = await Promise.allSettled(
    [...new Set(paths)].map((path) => deleteFile(path)),
  )

  return results.flatMap((result) => {
    if (result.status === 'fulfilled') {
      return []
    }

    return [
      result.reason instanceof Error
        ? result.reason
        : new Error('Nie udało się usunąć pliku.'),
    ]
  })
}

async function throwAfterCleanup(
  originalError: unknown,
  paths: string[],
): Promise<never> {
  const cleanupErrors = await cleanupFiles(paths)

  const originalMessage =
    originalError instanceof Error
      ? originalError.message
      : 'Nie udało się przesłać zdjęcia.'

  if (cleanupErrors.length > 0) {
    throw new Error(
      `${originalMessage} Nie udało się również usunąć wszystkich częściowo przesłanych plików. Spróbuj ponownie później.`,
    )
  }

  if (originalError instanceof Error) {
    throw originalError
  }

  throw toStorageError(originalError)
}

/**
 * Przesyła zdjęcie główne i miniaturkę.
 * Postęp jest liczony na podstawie łącznej liczby bajtów.
 *
 * `signal` przerywa trwający upload (`storage/canceled`); pliki tego zdjęcia,
 * które zdążyły trafić do Storage, są wtedy usuwane jak przy każdym błędzie.
 */
export async function uploadListingImage(
  uid: string,
  listingId: string,
  processed: ProcessedImage,
  onProgress?: UploadProgress,
  signal?: AbortSignal,
): Promise<UploadListingImageResult> {
  validateId(uid, 'uid')
  validateId(listingId, 'listingId')
  validateProcessedImage(processed)

  const imageId = crypto.randomUUID()

  validateId(imageId, 'imageId')

  const mainPath = storagePath(
    uid,
    listingId,
    imageId,
    processed.extension,
  )

  const thumbPath = thumbStoragePath(
    uid,
    listingId,
    imageId,
    processed.extension,
  )

  const mainSize = processed.main.size
  const thumbSize = processed.thumb.size
  const totalSize = mainSize + thumbSize

  let mainTransferred = 0
  let thumbTransferred = 0
  let lastProgress = -1

  function reportProgress(): void {
    if (!onProgress) return

    const transferred = mainTransferred + thumbTransferred

    // 100% zgłaszamy dopiero po przesłaniu obu plików
    // i uzyskaniu obu adresów URL.
    const percent = Math.min(
      99,
      Math.round((transferred / totalSize) * 100),
    )

    if (percent !== lastProgress) {
      lastProgress = percent
      onProgress(percent)
    }
  }

  let mainResult: {
    downloadUrl: string
    task: UploadTask
  }

  try {
    mainResult = await uploadBlob(
      mainPath,
      processed.main,
      processed.mimeType,
      (percent) => {
        mainTransferred = (percent / 100) * mainSize
        reportProgress()
      },
      signal,
    )
  } catch (error) {
    // Próba sprzątania obejmuje również przypadek,
    // gdy plik przesłano, ale pobranie URL się nie powiodło.
    return throwAfterCleanup(error, [mainPath])
  }

  let thumbResult: {
    downloadUrl: string
    task: UploadTask
  }

  try {
    thumbResult = await uploadBlob(
      thumbPath,
      processed.thumb,
      processed.mimeType,
      (percent) => {
        thumbTransferred = (percent / 100) * thumbSize
        reportProgress()
      },
      signal,
    )
  } catch (error) {
    // Usuwamy obydwa pliki. Miniaturka również mogła
    // zostać przesłana przed błędem getDownloadURL().
    return throwAfterCleanup(error, [
      mainPath,
      thumbPath,
    ])
  }

  if (onProgress) {
    onProgress(100)
  }

  return {
    image: {
      id: imageId,
      path: mainPath,
      thumbPath,
      url: mainResult.downloadUrl,
      thumbUrl: thumbResult.downloadUrl,
      width: processed.width,
      height: processed.height,
    },
    mainTask: mainResult.task,
    thumbTask: thumbResult.task,
  }
}

/**
 * Usuwa pliki na podstawie ich znanych ścieżek.
 *
 * Dostęp do plików innych użytkowników musi być
 * dodatkowo blokowany przez Firebase Storage Rules.
 */
export async function deleteListingImages(
  paths: string[],
): Promise<void> {
  if (paths.length === 0) return

  for (const path of paths) {
    validateStoragePath(path)
  }

  const uniquePaths = [...new Set(paths)]

  // Nie pozwalamy jedną operacją usunąć plików
  // należących do różnych użytkowników lub ogłoszeń.
  const scopes = uniquePaths.map((path) => {
    const match = STORAGE_PATH_PATTERN.exec(path)

    if (!match) {
      throw new Error('Nieprawidłowa ścieżka pliku.')
    }

    return `${match[1]}/${match[2]}`
  })

  if (new Set(scopes).size > 1) {
    throw new Error(
      'Nie można usuwać plików z różnych ogłoszeń jednocześnie.',
    )
  }

  const errors = await cleanupFiles(uniquePaths)

  if (errors.length > 0) {
    throw errors[0]
  }
}

/**
 * Usuwa zdjęcia główne i miniaturki należące
 * do jednego ogłoszenia.
 *
 * Funkcja korzysta z zapisanych ścieżek,
 * ponieważ nie wymaga listAll().
 */
export async function deleteListingFolder(
  images: ListingImage[],
): Promise<void> {
  if (images.length === 0) return

  const firstPath = STORAGE_PATH_PATTERN.exec(images[0].path)

  if (!firstPath) {
    throw new Error('Nieprawidłowa ścieżka zdjęcia.')
  }

  const uid = firstPath[1]
  const listingId = firstPath[2]

  const paths: string[] = []

  for (const image of images) {
    validateId(image.id, 'imageId')

    const mainMatch = STORAGE_PATH_PATTERN.exec(image.path)

    if (
      !mainMatch ||
      mainMatch[1] !== uid ||
      mainMatch[2] !== listingId ||
      mainMatch[3] !== image.id ||
      mainMatch[4] !== undefined
    ) {
      throw new Error(
        'Zdjęcie nie należy do wskazanego ogłoszenia.',
      )
    }

    const extension = mainMatch[5] as ImageExtension

    const expectedThumb = thumbStoragePath(
      uid,
      listingId,
      image.id,
      extension,
    )

    if (image.thumbPath !== expectedThumb) {
      throw new Error(
        'Nieprawidłowa ścieżka miniaturki.',
      )
    }

    paths.push(image.path, image.thumbPath)
  }

  await deleteListingImages(paths)
}

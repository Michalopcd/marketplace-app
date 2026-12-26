import { getFirebaseStorage } from './firebaseStorage'
import { processImage } from './imageService'
import { deleteFile, uploadBlob } from './storageService'
import { getAvatarUrlFromServer, setAvatarUrl } from './usersService'

/**
 * Profile avatar in Firebase Storage (Issue #56): `users/{uid}/avatar/{avatarId}.{webp|jpg}`.
 * The image is the ≤400 px thumbnail from `processImage` (no EXIF, re-encoded). Every
 * upload is a new file, so a cached old URL never shows a newer picture.
 */
const UID_PATTERN = /^[A-Za-z0-9_-]+$/
const AVATAR_FILE_PATTERN = /^[A-Za-z0-9_-]+\.(?:webp|jpg)$/

function assertSafeUid(uid: string): void {
  if (!UID_PATTERN.test(uid)) throw new Error('Nieprawidłowy identyfikator użytkownika.')
}

/**
 * Storage path of the user's own avatar from its download URL, or `null` when the
 * URL does not point at exactly one file in `users/{uid}/avatar/` of the app's own
 * bucket (`/v0/b/{bucket}/o/…`, http or https). Only paths checked here are ever
 * deleted, so a crafted URL with another bucket or folder cannot remove files.
 * The host is not compared: the file is always deleted through the app's own
 * Storage instance, and Firestore Rules already limit which hosts are saved.
 */
export function avatarPathFromUrl(url: string | null, uid: string, bucket: string | undefined): string | null {
  if (!url || !bucket || !UID_PATTERN.test(uid)) return null

  let encodedPath: string
  try {
    const { protocol, pathname } = new URL(url)
    const objectsPrefix = `/v0/b/${bucket}/o/`
    if ((protocol !== 'http:' && protocol !== 'https:') || !pathname.startsWith(objectsPrefix)) return null
    encodedPath = pathname.slice(objectsPrefix.length)
  } catch {
    return null
  }

  let path: string
  try {
    path = decodeURIComponent(encodedPath)
  } catch {
    return null
  }

  const prefix = `users/${uid}/avatar/`
  if (!path.startsWith(prefix)) return null
  return AVATAR_FILE_PATTERN.test(path.slice(prefix.length)) ? path : null
}

async function deleteQuietly(path: string): Promise<void> {
  try {
    await deleteFile(path)
  } catch {
    // Best effort: a file left in the owner's own folder is harmless.
  }
}

/** After a failed save: an orphaned file is safer than deleting the active avatar. */
async function deleteIfUnused(uid: string, path: string, downloadUrl: string): Promise<void> {
  let currentUrl: string | null
  try {
    currentUrl = await getAvatarUrlFromServer(uid)
  } catch {
    return
  }
  if (currentUrl !== downloadUrl) await deleteQuietly(path)
}

async function deleteOwnAvatar(url: string | null, uid: string): Promise<void> {
  const path = avatarPathFromUrl(url, uid, getFirebaseStorage().app.options.storageBucket)
  if (path) await deleteQuietly(path)
}

/**
 * Processes and uploads a new avatar, saves its URL in the profile and then
 * deletes the previous file. If saving the profile fails, the error is thrown and
 * the old avatar stays; the new file is removed only when the server (not the
 * local cache) confirms the profile does not point at it, because a write can
 * succeed on the server while the client still gets an error.
 * Returns the new download URL.
 */
export async function uploadAvatar(uid: string, file: File): Promise<string> {
  assertSafeUid(uid)

  const result = await processImage(file)
  if (!result.ok) throw new Error(result.error.message)

  const { thumb, mimeType, extension } = result.image
  const path = `users/${uid}/avatar/${crypto.randomUUID()}.${extension}`
  let downloadUrl: string
  try {
    ;({ downloadUrl } = await uploadBlob(path, thumb, mimeType))
  } catch (error) {
    // The file may already be stored (e.g. getDownloadURL failed). Nothing points
    // at this new path yet, so removing it is always safe; "not found" is ignored.
    await deleteQuietly(path)
    throw error
  }

  let previousUrl: string | null
  try {
    previousUrl = await setAvatarUrl(uid, downloadUrl)
  } catch (error) {
    await deleteIfUnused(uid, path, downloadUrl)
    throw error
  }

  await deleteOwnAvatar(previousUrl, uid)
  return downloadUrl
}

/** Clears `avatarUrl` and then deletes the old file (best effort). */
export async function removeAvatar(uid: string): Promise<void> {
  assertSafeUid(uid)
  const previousUrl = await setAvatarUrl(uid, null)
  await deleteOwnAvatar(previousUrl, uid)
}

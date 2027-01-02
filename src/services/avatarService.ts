import { processAvatar } from './imageService'
import { rememberPicture } from './pictureService'
import { saveAvatar } from './usersService'

/**
 * Profile photo (Issue #56), kept in Firestore next to the profile (Issue #84) so that it needs
 * no Firebase Storage. The photo and its address in the profile are saved in one transaction.
 */

/** Compresses and saves a new photo in place of the previous one. Returns its address. */
export async function uploadAvatar(uid: string, file: File): Promise<string> {
  const result = await processAvatar(file)
  if (!result.ok) throw new Error(result.error.message)

  const address = await saveAvatar(uid, result.blob)
  if (!address) throw new Error('Nie udało się zapisać zdjęcia.')
  rememberPicture(address, result.blob)
  return address
}

export async function removeAvatar(uid: string): Promise<void> {
  await saveAvatar(uid, null)
}

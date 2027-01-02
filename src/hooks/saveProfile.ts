import { updateSessionProfile } from '../services/authService'
import { removeAvatar, uploadAvatar } from '../services/avatarService'
import { updateProfile } from '../services/usersService'
import type { SessionProfileChanges } from '../types/auth'
import type { ProfileFormValues } from '../utils/profileSchema'

/** What EDIT PROFILE does with the photo (Issue #57, D4: saved only on "Zapisz"). */
export type AvatarChange = { kind: 'keep' } | { kind: 'new'; file: File } | { kind: 'remove' }

export interface SaveProfileResult {
  /** Name and photo to show in the session (Redux) – also when Firebase Auth failed. */
  session: SessionProfileChanges
  /** The text was saved, the photo was not (the previous one is unchanged). */
  avatarFailed: boolean
  /** Firestore saved the profile, but copying it to Firebase Auth failed (D3). */
  sessionFailed: boolean
}

/**
 * Saves EDIT PROFILE with the Issue #56 services, in this order:
 * 1. name, bio and location (`updateProfile`) – an error here is thrown, nothing else changes;
 * 2. the photo (`uploadAvatar` / `removeAvatar`) – an error is reported, the text stays saved;
 * 3. the name and photo in Firebase Auth (`updateSessionProfile`) – an error is reported.
 */
export async function saveProfile(
  uid: string,
  values: ProfileFormValues,
  avatar: AvatarChange,
): Promise<SaveProfileResult> {
  await updateProfile(uid, values)

  const displayName = values.name.trim()
  const session: SessionProfileChanges = { displayName }
  let avatarFailed = false

  try {
    if (avatar.kind === 'new') session.avatarUrl = await uploadAvatar(uid, avatar.file)
    if (avatar.kind === 'remove') {
      await removeAvatar(uid)
      session.avatarUrl = null
    }
  } catch {
    avatarFailed = true
  }

  let sessionFailed = false
  try {
    await updateSessionProfile(uid, { displayName })
  } catch {
    sessionFailed = true
  }

  return { session, avatarFailed, sessionFailed }
}

import type { PublicUser, UserId } from '../types/user'
import type { ProfileFormValues } from '../utils/profileSchema'
import { isFirestoreAvailable } from './firebase'
import type { ProfileCheckResult } from './firestore/users'
import { loadFirestore, loadFirestoreForWrite } from './firestoreLoader'

/**
 * User profiles for the rest of the app. The Firestore code itself is in `firestore/users.ts`
 * and is downloaded on first use (Issue #84); see there for what each function does.
 */
export type { ProfileCheckResult } from './firestore/users'

/** Does nothing without a usable Firebase configuration. Throws on Firestore errors. */
export async function ensureUserProfile(uid: string, name: string): Promise<void> {
  if (!isFirestoreAvailable()) return
  return (await loadFirestoreForWrite()).users.ensureUserProfile(uid, name)
}

/** Never throws: a failed download is an `error` like any other failed check. */
export async function checkAndRepairProfile(
  uid: string,
  displayName: string | null,
): Promise<ProfileCheckResult> {
  if (!isFirestoreAvailable()) return 'ready'

  try {
    // For writing: the check may create the missing profile.
    return await (await loadFirestoreForWrite()).users.checkAndRepairProfile(uid, displayName)
  } catch {
    return 'error'
  }
}

export async function getPublicUser(userId: UserId): Promise<PublicUser | null> {
  if (!isFirestoreAvailable()) return null
  return (await loadFirestore()).users.getPublicUser(userId)
}

export async function updateProfile(uid: string, input: ProfileFormValues): Promise<void> {
  return (await loadFirestoreForWrite()).users.updateProfile(uid, input)
}

export async function setAvatarUrl(uid: string, avatarUrl: string | null): Promise<string | null> {
  return (await loadFirestoreForWrite()).users.setAvatarUrl(uid, avatarUrl)
}

export async function getAvatarUrlFromServer(uid: string): Promise<string | null> {
  return (await loadFirestore()).users.getAvatarUrlFromServer(uid)
}

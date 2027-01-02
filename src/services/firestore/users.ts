import {
  Bytes,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore'
import type { PublicUser, UserId } from '../../types/user'
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from '../../utils/profileLimits'
import type { ProfileFormValues } from '../../utils/profileSchema'
import { avatarPath, newAvatarAddress } from '../../utils/storedPicture'
import { getFirebaseDb } from './db'

export type ProfileCheckResult = 'ready' | 'missing' | 'error'

export interface ProfileCheck {
  status: ProfileCheckResult
  /** Given with `ready`, so the header needs no read of its own (Issue #84). */
  avatarUrl?: string | null
}

function isTimestamp(v: unknown): v is Timestamp {
  return v !== null && typeof v === 'object' && 'toDate' in (v as Record<string, unknown>)
}

function toIso(ts: Timestamp): string {
  return ts.toDate().toISOString()
}

function avatarUrlOf(data: DocumentData | undefined): string | null {
  return typeof data?.avatarUrl === 'string' ? data.avatarUrl : null
}

function isValidName(name: string | null | undefined): name is string {
  if (!name) return false
  const trimmed = name.trim()
  return trimmed.length >= NAME_MIN_LENGTH && trimmed.length <= NAME_MAX_LENGTH
}

/**
 * Idempotent "create if not exists" for `/users/{uid}` (Issue #35, D7).
 * Uses a Firestore transaction so a concurrent call never overwrites an existing profile.
 * Returns the photo address of an existing profile. Throws on Firestore errors — the caller
 * decides how to handle them.
 */
export async function ensureUserProfile(uid: string, name: string): Promise<string | null> {
  const trimmed = name.trim()
  if (trimmed.length < NAME_MIN_LENGTH || trimmed.length > NAME_MAX_LENGTH) {
    throw new Error(`Name must be ${NAME_MIN_LENGTH}–${NAME_MAX_LENGTH} characters.`)
  }

  const db = getFirebaseDb()
  const ref = doc(db, 'users', uid)

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists()) return avatarUrlOf(snap.data())
    tx.set(ref, {
      name: trimmed,
      avatarUrl: null,
      bio: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    return null
  })
}

/**
 * Checks whether a Firestore profile exists for the given uid and repairs it
 * when possible (D7 self-heal). Called by the auth listener after every sign-in
 * and session restore.
 */
export async function checkAndRepairProfile(
  uid: string,
  displayName: string | null,
): Promise<ProfileCheck> {
  try {
    const db = getFirebaseDb()
    const snap = await getDoc(doc(db, 'users', uid))

    if (snap.exists()) return { status: 'ready', avatarUrl: avatarUrlOf(snap.data()) }

    if (!isValidName(displayName)) return { status: 'missing' }

    return { status: 'ready', avatarUrl: await ensureUserProfile(uid, displayName) }
  } catch {
    return { status: 'error' }
  }
}

/**
 * Public profile for product details (D3, D6), read from Firestore. Only the public
 * fields are copied. Returns `null` for missing profiles and re-throws network errors so the caller can distinguish "not found" from "failed".
 */
export async function getPublicUser(userId: UserId): Promise<PublicUser | null> {
  const db = getFirebaseDb()
  const ref = doc(db, 'users', userId)
  let snap = await getDoc(ref)
  // "Missing" may be out of date (Issue #71): the SDK shares one server listener between
  // reads of a document, so this read can get the answer of the session check that
  // started before the profile was saved. A transaction always reads the current state.
  if (!snap.exists()) snap = await runTransaction(db, (tx) => tx.get(ref))
  if (!snap.exists()) return null

  const data = snap.data()
  const name = data.name
  const createdAt = data.createdAt
  const updatedAt = data.updatedAt

  if (typeof name !== 'string' || !isTimestamp(createdAt) || !isTimestamp(updatedAt)) {
    return null
  }

  return {
    id: userId,
    name,
    avatarUrl: avatarUrlOf(data),
    bio: typeof data.bio === 'string' ? data.bio : '',
    location: typeof data.location === 'string' ? data.location : undefined,
    createdAt: toIso(createdAt),
    updatedAt: toIso(updatedAt),
  }
}

/**
 * Saves the editable profile fields of `/users/{uid}` (Issue #56). The input is
 * validated with the same limits as `firestore.rules`. `location`: omitted keeps
 * the saved value, blank removes the field, text is saved trimmed. The avatar is changed only through `saveAvatar` (avatarService).
 * Throws on invalid input and on Firestore errors.
 */
export async function updateProfile(uid: string, input: ProfileFormValues): Promise<void> {
  // Loaded here, not on start: zod is needed only when a profile is saved (Issue #79).
  const { profileSchema } = await import('../../utils/profileSchema')
  const { name, bio, location } = profileSchema.parse(input)

  await updateDoc(doc(getFirebaseDb(), 'users', uid), {
    name,
    bio,
    ...(location === undefined ? {} : { location: location || deleteField() }),
    updatedAt: serverTimestamp(),
  })
}

/** Whether the server has this `avatarUrl`, never answered from the local cache. */
async function hasAvatarUrl(uid: string, avatarUrl: string | null): Promise<boolean> {
  try {
    const snap = await getDocFromServer(doc(getFirebaseDb(), 'users', uid))
    return snap.data()?.avatarUrl === avatarUrl
  } catch {
    return false
  }
}

/**
 * Saves the profile photo (`null` removes it) together with its new address in the profile:
 * both or neither (Issue #84). Without a connection a transaction fails after a few attempts; a
 * batch would wait for it.
 * After an error the save may still have worked, with only its answer lost: the server decides.
 * Returns the address. Throws when the profile does not exist or Firestore fails.
 */
export async function saveAvatar(uid: string, photo: Blob | null): Promise<string | null> {
  const data = photo && Bytes.fromUint8Array(new Uint8Array(await photo.arrayBuffer()))
  const avatarUrl = photo && newAvatarAddress(uid)
  const db = getFirebaseDb()
  const profileRef = doc(db, 'users', uid)
  const photoRef = doc(db, avatarPath(uid))

  try {
    await runTransaction(db, async (tx) => {
      const profile = await tx.get(profileRef)
      if (!profile.exists()) throw new Error('Profil użytkownika nie istnieje.')

      if (data) tx.set(photoRef, { data })
      else tx.delete(photoRef)
      tx.update(profileRef, { avatarUrl, updatedAt: serverTimestamp() })
    })
  } catch (error) {
    const isRefused = (error as { code?: unknown }).code === 'permission-denied'
    if (isRefused || !(await hasAvatarUrl(uid, avatarUrl))) throw error
  }
  return avatarUrl
}

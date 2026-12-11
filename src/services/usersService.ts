import { doc, getDoc, runTransaction, serverTimestamp, type Timestamp } from 'firebase/firestore'
import { mockUsers } from '../data/mockUsers'
import type { PublicUser, UserId } from '../types/user'
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from '../utils/authSchemas'
import { toPublicUser } from '../utils/user'
import { getFirebaseDb, isFirestoreAvailable } from './firebase'

export type ProfileCheckResult = 'ready' | 'missing' | 'error'

function isMockUser(userId: UserId): boolean {
  return mockUsers.some((u) => u.id === userId)
}

function isTimestamp(v: unknown): v is Timestamp {
  return v !== null && typeof v === 'object' && 'toDate' in (v as Record<string, unknown>)
}

function toIso(ts: Timestamp): string {
  return ts.toDate().toISOString()
}

function isValidName(name: string | null | undefined): name is string {
  if (!name) return false
  const trimmed = name.trim()
  return trimmed.length >= NAME_MIN_LENGTH && trimmed.length <= NAME_MAX_LENGTH
}

/**
 * Idempotent "create if not exists" for `/users/{uid}` (Issue #35, D7).
 * Uses a Firestore transaction so a concurrent call never overwrites an existing profile.
 * Throws on Firestore errors — the caller decides how to handle them.
 */
export async function ensureUserProfile(uid: string, name: string): Promise<void> {
  if (!isFirestoreAvailable()) return

  const trimmed = name.trim()
  if (trimmed.length < NAME_MIN_LENGTH || trimmed.length > NAME_MAX_LENGTH) {
    throw new Error(`Name must be ${NAME_MIN_LENGTH}–${NAME_MAX_LENGTH} characters.`)
  }

  const db = getFirebaseDb()
  const ref = doc(db, 'users', uid)

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists()) return
    tx.set(ref, {
      name: trimmed,
      avatarUrl: null,
      bio: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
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
): Promise<ProfileCheckResult> {
  if (!isFirestoreAvailable()) return 'ready'

  try {
    const db = getFirebaseDb()
    const snap = await getDoc(doc(db, 'users', uid))

    if (snap.exists()) return 'ready'

    if (!isValidName(displayName)) return 'missing'

    await ensureUserProfile(uid, displayName)
    return 'ready'
  } catch {
    return 'error'
  }
}

/**
 * Public profile for product details (D3, D6). Mock users are served from local
 * data; real users are fetched from Firestore. Returns `null` for missing profiles
 * and re-throws network errors so the caller can distinguish "not found" from "failed".
 */
export async function getPublicUser(userId: UserId): Promise<PublicUser | null> {
  const mockUser = mockUsers.find((u) => u.id === userId)
  if (mockUser) return toPublicUser(mockUser)

  if (!isFirestoreAvailable()) return null

  const db = getFirebaseDb()
  const snap = await getDoc(doc(db, 'users', userId))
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
    avatarUrl: (data.avatarUrl as string | null) ?? null,
    bio: typeof data.bio === 'string' ? data.bio : '',
    location: typeof data.location === 'string' ? data.location : undefined,
    createdAt: toIso(createdAt),
    updatedAt: toIso(updatedAt),
  }
}

export { isMockUser }

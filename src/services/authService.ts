
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import type { AuthUser, RegisterResult, SessionProfileChanges } from '../types/auth'
import { PROFILE_UPDATE_ERROR_MESSAGE, toAuthError } from '../utils/authErrors'
import { getFirebaseAuth } from './firebase'
import { ensureUserProfile } from './usersService'

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    ...(user.photoURL ? { photoURL: user.photoURL } : {}),
  }
}

export async function register(
  name: string,
  email: string,
  password: string,
): Promise<RegisterResult> {
  const auth = getFirebaseAuth()
  const displayName = name.trim()

  let user: User

  try {
    const credential = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    )
    user = credential.user
  } catch (error) {
    throw toAuthError(error, 'register')
  }

  let displayNameError: string | null = null

  try {
    await updateProfile(user, { displayName })
  } catch {
    displayNameError = PROFILE_UPDATE_ERROR_MESSAGE
  }

  let firestoreError: string | null = null

  try {
    await ensureUserProfile(user.uid, displayName)
  } catch {
    firestoreError = 'Nie udało się utworzyć profilu sprzedającego.'
  }

  const finalName = displayNameError ? null : displayName

  return {
    user: {
      ...toAuthUser(user),
      displayName: finalName,
    },
    displayNameError,
    firestoreError,
  }
}

export async function login(
  email: string,
  password: string,
): Promise<AuthUser> {
  const auth = getFirebaseAuth()

  try {
    const credential = await signInWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    )

    return toAuthUser(credential.user)
  } catch (error) {
    throw toAuthError(error, 'login')
  }
}

export async function logout(): Promise<void> {
  const auth = getFirebaseAuth()

  try {
    await signOut(auth)
  } catch (error) {
    throw toAuthError(error, 'logout')
  }
}

/**
 * Copies the saved profile name and photo to the signed-in Firebase user
 * (Issue #57), so the header shows them after a reload. Throws when nobody is
 * signed in or Firebase fails; `/users/{uid}` stays the source of truth.
 */
/** Copies the saved name and photo to Firebase Auth – only for the account they were saved for. */
export async function updateSessionProfile(uid: string, changes: SessionProfileChanges): Promise<void> {
  const user = getFirebaseAuth().currentUser
  if (!user) throw new Error('Nikt nie jest zalogowany.')
  // Another account signed in while the profile was saving: do not give it these data.
  if (user.uid !== uid) throw new Error('Sesja zmieniła się podczas zapisu.')
  await updateProfile(user, changes)
}

export function subscribeToAuthChanges(
  callback: (user: AuthUser | null) => void,
  onError?: (error: Error) => void,
): () => void {
  return onAuthStateChanged(
    getFirebaseAuth(),
    (user) => {
      callback(user ? toAuthUser(user) : null)
    },
    onError,
  )
}

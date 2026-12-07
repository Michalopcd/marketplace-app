import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import type { AuthUser, RegisterResult } from '../types/auth'
import { PROFILE_UPDATE_ERROR_MESSAGE, toAuthError } from '../utils/authErrors'
import { getFirebaseAuth } from './firebase'

/**
 * The only place the app talks to Firebase Authentication (Issue #22).
 * Every function returns a serializable `AuthUser`; the Firebase `User` stays here.
 * Firebase failures are thrown as `AuthError` with a Polish message (see utils/authErrors).
 * A missing configuration is thrown as-is (it is read outside the try blocks),
 * so a setup problem is never shown as a user error.
 */
function toAuthUser(user: User): AuthUser {
  return { uid: user.uid, email: user.email, displayName: user.displayName }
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
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password)
    user = credential.user
  } catch (error) {
    throw toAuthError(error, 'register')
  }

  try {
    await updateProfile(user, { displayName })
  } catch {
    // The account exists and the user is signed in; only the name is missing.
    return { user: { ...toAuthUser(user), displayName: null }, profileError: PROFILE_UPDATE_ERROR_MESSAGE }
  }

  // onAuthStateChanged fired before updateProfile and will not fire again,
  // so the caller gets the name from here (synced to Redux in Issue #23).
  return { user: { ...toAuthUser(user), displayName }, profileError: null }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const auth = getFirebaseAuth()
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password)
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

/** Calls `callback` with the current user on every sign-in and sign-out. Returns the unsubscribe function. */
export function subscribeToAuthChanges(callback: (user: AuthUser | null) => void): () => void {
  return onAuthStateChanged(getFirebaseAuth(), (user) => {
    callback(user ? toAuthUser(user) : null)
  })
}

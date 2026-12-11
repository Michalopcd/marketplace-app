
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
import { ensureUserProfile } from './usersService'

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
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

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'
import { resolveFirebaseSetup, type FirebaseSetup } from './firebaseConfig'

let authInstance: Auth | null = null
let dbInstance: Firestore | null = null
let storageInstance: FirebaseStorage | null = null
let cachedSetup: FirebaseSetup | null = null

export function isFirestoreAvailable(): boolean {
  return getSetup().firestoreEmulatorUrl !== null
}

function getSetup(): FirebaseSetup {
  if (!cachedSetup) cachedSetup = resolveFirebaseSetup(import.meta.env)
  return cachedSetup
}

function getOrInitApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(getSetup().options)
}

/**
 * The app's single Firebase Auth instance (Issue #22). Created on first use, not on
 * import, so pages that never touch auth do not need a Firebase configuration.
 * Only `src/services/` may call this.
 */
export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance

  const { emulatorUrl } = getSetup()
  const auth = getAuth(getOrInitApp())
  if (emulatorUrl) connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true })

  authInstance = auth
  return auth
}

/**
 * The app's single Firestore instance (Issue #33). Available only in emulator mode
 * (D11: no production Firestore in Sprint 4). Only `src/services/` may call this.
 */
export function getFirebaseDb(): Firestore {
  if (dbInstance) return dbInstance

  const { firestoreEmulatorUrl } = getSetup()
  if (!firestoreEmulatorUrl) {
    throw new Error(
      'Firestore is only available in emulator mode (VITE_USE_AUTH_EMULATOR=true). ' +
        'Production Firestore is not configured yet.',
    )
  }

  const db = getFirestore(getOrInitApp())
  const url = new URL(firestoreEmulatorUrl)
  connectFirestoreEmulator(db, url.hostname, Number(url.port))

  dbInstance = db
  return db
}

/**
 * The app's single Cloud Storage instance (Issue #33). Available only in emulator mode
 * (D11: no production Storage in Sprint 4). Only `src/services/` may call this.
 */
export function getFirebaseStorage(): FirebaseStorage {
  if (storageInstance) return storageInstance

  const { storageEmulatorUrl } = getSetup()
  if (!storageEmulatorUrl) {
    throw new Error(
      'Cloud Storage is only available in emulator mode (VITE_USE_AUTH_EMULATOR=true). ' +
        'Production Storage is not configured yet.',
    )
  }

  const storage = getStorage(getOrInitApp())
  const url = new URL(storageEmulatorUrl)
  connectStorageEmulator(storage, url.hostname, Number(url.port))

  storageInstance = storage
  return storage
}

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { resolveFirebaseSetup, type FirebaseSetup } from './firebaseConfig'

let authInstance: Auth | null = null
let dbInstance: Firestore | null = null
let cachedSetup: FirebaseSetup | null = null

export function isFirestoreAvailable(): boolean {
  return getSetup().firestoreEmulatorUrl !== null
}

/** The resolved configuration; also used by `firebaseStorage.ts`. Only `src/services/` may call this. */
export function getSetup(): FirebaseSetup {
  if (!cachedSetup) cachedSetup = resolveFirebaseSetup(import.meta.env)
  return cachedSetup
}

/** The one Firebase app, created on first use; also used by `firebaseStorage.ts`. */
export function getOrInitApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(getSetup().options)
}

/**
 * Auth with the same persistence as `getAuth`, but without the popup/redirect
 * resolver: the app signs in with e-mail and password only, so Google's iframe
 * script (gapi) and that code are not loaded on start (Issue #79). `getAuth` is
 * not used even as a fallback, because importing it keeps that code in the bundle;
 * `initializeAuth` with the same options returns the existing instance (hot reload).
 */
function createAuth(app: FirebaseApp): Auth {
  return initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
  })
}

/**
 * The app's single Firebase Auth instance (Issue #22). Created on first use, not on
 * import, so pages that never touch auth do not need a Firebase configuration.
 * Only `src/services/` may call this.
 */
export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance

  const { emulatorUrl } = getSetup()
  const auth = createAuth(getOrInitApp())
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

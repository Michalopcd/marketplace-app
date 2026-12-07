import { getApp, getApps, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { resolveFirebaseSetup } from './firebaseConfig'

let authInstance: Auth | null = null

/**
 * The app's single Firebase Auth instance (Issue #22). Created on first use, not on
 * import, so pages that never touch auth do not need a Firebase configuration.
 * Only `src/services/` may call this.
 */
export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance

  const { options, emulatorUrl } = resolveFirebaseSetup(import.meta.env)
  // Reuse the app after a hot reload instead of initializing it twice.
  const app = getApps().length > 0 ? getApp() : initializeApp(options)
  const auth = getAuth(app)
  if (emulatorUrl) connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true })

  authInstance = auth
  return auth
}

import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'
import { getOrInitApp, getSetup } from './firebase'

/*
 * Kept apart from firebase.ts (Issue #79): the Storage SDK is needed only to save
 * or delete photos, so it is not part of the code loaded on start. It still uses
 * the one Firebase app and configuration from firebase.ts.
 */
let storageInstance: FirebaseStorage | null = null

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

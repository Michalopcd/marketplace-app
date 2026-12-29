import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'
import { getOrInitApp, getSetup } from './firebase'

/*
 * Kept apart from firebase.ts (Issue #79): the Storage SDK is needed only to save
 * or delete photos, so it is not part of the code loaded on start. It still uses
 * the one Firebase app and configuration from firebase.ts.
 */
let storageInstance: FirebaseStorage | null = null

/**
 * The app's single Cloud Storage instance (Issue #33): the emulator, or the real project in
 * a production build (Issue #84, see firebaseConfig.ts). Only `src/services/` may call this.
 */
export function getFirebaseStorage(): FirebaseStorage {
  if (storageInstance) return storageInstance

  const { storageEmulatorUrl } = getSetup()
  const storage = getStorage(getOrInitApp())
  if (storageEmulatorUrl) {
    const url = new URL(storageEmulatorUrl)
    connectStorageEmulator(storage, url.hostname, Number(url.port))
  }

  storageInstance = storage
  return storage
}

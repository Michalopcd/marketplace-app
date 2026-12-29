import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { getOrInitApp, getSetup } from '../firebase'

let dbInstance: Firestore | null = null

/**
 * The app's single Firestore instance (Issue #33): the emulator, or the real project in a
 * production build (Issue #84, see firebaseConfig.ts). Only `src/services/firestore/` may call this.
 */
export function getFirebaseDb(): Firestore {
  if (dbInstance) return dbInstance

  const { firestoreEmulatorUrl } = getSetup()
  const db = getFirestore(getOrInitApp())
  if (firestoreEmulatorUrl) {
    const url = new URL(firestoreEmulatorUrl)
    connectFirestoreEmulator(db, url.hostname, Number(url.port))
  }

  dbInstance = db
  return db
}

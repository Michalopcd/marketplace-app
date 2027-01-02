/**
 * Issue #39 – cancelling, failing and re-trying a publish against the local
 * emulators (Auth 9099, Firestore 8080, Storage 9199, project demo-now-marketplace).
 *
 * Uses the real Storage and Firestore services: only `firebase.ts` and
 * `firebaseStorage.ts` are replaced so the service code talks to this test's app instance.
 *
 * Non-destructive on purpose: it never clears the emulators. Each run signs up
 * its own account, the checks only look inside that account's folder, and the
 * clean-up removes only that account's data.
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signOut,
  type Auth,
} from 'firebase/auth'
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDocs,
  limit,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore'
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/firebase', () => ({
  isFirestoreAvailable: () => true,
  currentUserId: () => null,
}))
vi.mock('../../src/services/firestore/db', () => ({ getFirebaseDb: vi.fn() }))

vi.mock('../../src/services/firebaseStorage', () => ({ getFirebaseStorage: vi.fn() }))

import { getFirebaseDb } from '../../src/services/firestore/db'
import { getFirebaseStorage } from '../../src/services/firebaseStorage'
import type { ProcessedImage } from '../../src/services/imageService'
import {
  createListing,
  deleteListing,
  isListingCreationCancelled,
  ListingCreationCancelledError,
  type CreateListingInput,
  type ImageToUpload,
} from '../../src/services/listingsService'
import type { Listing } from '../../src/types/listing'
import { BUCKET, deleteTestUsersData, filesOf, PROJECT_ID } from './emulatorAdmin'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'

let app: FirebaseApp
let auth: Auth
let db: Firestore
let storage: FirebaseStorage
let uid: string

/** Every file in this run's user folder. */
function listUserFiles(): Promise<string[]> {
  return filesOf(uid)
}

async function userListingIds(): Promise<string[]> {
  const snap = await getDocs(
    query(collection(db, 'listings'), where('userId', '==', uid), limit(20)),
  )
  return snap.docs.map((item) => item.id)
}

function webpImage(label: string): ImageToUpload {
  // 64 KB per file, so each upload takes a moment and can be interrupted.
  const bytes = new Uint8Array(64 * 1024).fill(label.charCodeAt(0))
  const processed: ProcessedImage = {
    main: new Blob([bytes], { type: 'image/webp' }),
    thumb: new Blob([bytes.slice(0, 16 * 1024)], { type: 'image/webp' }),
    width: 800,
    height: 600,
    mimeType: 'image/webp',
    extension: 'webp',
  }
  return { processed }
}

function input(): CreateListingInput {
  return {
    userId: uid,
    title: `Anulowanie ${RUN_ID}`,
    description: 'Ogłoszenie z testu integracyjnego anulowania publikacji.',
    price: 19.99,
    category: 'home',
    condition: 'good',
  }
}

async function createProfile(): Promise<void> {
  await setDoc(doc(db, 'users', uid), {
    name: `Tester ${RUN_ID}`,
    avatarUrl: null,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

beforeAll(async () => {
  app = initializeApp(
    {
      apiKey: 'demo-api-key',
      projectId: PROJECT_ID,
      storageBucket: BUCKET,
    },
    `integration-cancel-${RUN_ID}`,
  )

  auth = getAuth(app)
  db = getFirestore(app)
  storage = getStorage(app)

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)

  vi.mocked(getFirebaseDb).mockReturnValue(db)
  vi.mocked(getFirebaseStorage).mockReturnValue(storage)

  const credential = await createUserWithEmailAndPassword(
    auth,
    `cancel-${RUN_ID}@test.integration`,
    PASSWORD,
  )
  uid = credential.user.uid
})

afterAll(async () => {
  await signOut(auth).catch(() => {})
  // Only this run's account: its profile, any listing or file left and the account.
  if (uid) await deleteTestUsersData([uid])
  await deleteApp(app)
})

describe('createListing on the emulators – cancel, failure and retry', () => {
  it('cancelling before anything is uploaded leaves no files and no listing', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      createListing(input(), [webpImage('a')], undefined, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(ListingCreationCancelledError)

    expect(await listUserFiles()).toEqual([])
    expect(await userListingIds()).toEqual([])
  })

  it('cancelling mid-upload removes every uploaded file and saves no listing', async () => {
    const controller = new AbortController()
    const uploadedBeforeCancel: string[][] = []

    // Cancel once the second of three images has started uploading: the first
    // one is complete in Storage by then, the second one is in flight.
    const onProgress = (percent: number) => {
      if (percent > 34 && !controller.signal.aborted) {
        controller.abort()
      }
    }

    // Record what reached Storage just before the cancel, to prove the cleanup
    // really had something to remove.
    const recordingProgress = (percent: number) => {
      if (percent > 34 && !controller.signal.aborted) {
        void listUserFiles().then((files) => uploadedBeforeCancel.push(files))
      }
      onProgress(percent)
    }

    const error = await createListing(
      input(),
      [webpImage('b'), webpImage('c'), webpImage('d')],
      recordingProgress,
      { signal: controller.signal },
    ).catch((err: unknown) => err)

    expect(isListingCreationCancelled(error)).toBe(true)
    expect((error as ListingCreationCancelledError).cleanupFailed).toBe(false)
    expect(uploadedBeforeCancel.flat().length).toBeGreaterThan(0)
    expect(await listUserFiles()).toEqual([])
    expect(await userListingIds()).toEqual([])
  })

  it('a failed save removes its files, and the retry leaves only the published files', async () => {
    // No profile yet: Firestore Rules reject the listing after the upload.
    await expect(createListing(input(), [webpImage('e')])).rejects.toThrow(
      'Nie udało się zapisać ogłoszenia. Brak uprawnień do tej operacji.',
    )

    expect(await listUserFiles()).toEqual([])
    expect(await userListingIds()).toEqual([])

    // The user repairs the profile and publishes the same data again.
    await createProfile()
    const listing: Listing = await createListing(input(), [webpImage('f'), webpImage('g')])

    expect(await userListingIds()).toEqual([listing.id])

    const expectedFiles = listing.images
      .flatMap((image) => [image.path, image.thumbPath])
      .sort()
    expect(expectedFiles).toHaveLength(4)
    expect(await listUserFiles()).toEqual(expectedFiles)

    // Tidy up only what this test published.
    await deleteListing(listing)
    expect(await listUserFiles()).toEqual([])
  })
})

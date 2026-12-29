/**
 * Issue #40 – editing, "sold" and deleting against the local emulators
 * (Auth 9099, Firestore 8080, Storage 9199, project demo-now-marketplace),
 * with the real listings and Storage services: only `firebase.ts` and
 * `firebaseStorage.ts` are replaced so the services talk to this test's app instance.
 *
 * Covers what listingsCrud (Storage mocked) cannot: photos really leave
 * Storage after an edit or a deletion, and nobody but the owner can change
 * or delete a listing or its files – through the services or directly.
 *
 * Non-destructive: it never clears the emulators. Each test signs up its own
 * accounts, and `afterEach` removes only their listings, profiles, files and
 * accounts.
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore'
import {
  connectStorageEmulator,
  deleteObject,
  getStorage,
  ref,
  type FirebaseStorage,
} from 'firebase/storage'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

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
  setListingSold,
  updateListing,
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

interface TestUser {
  uid: string
  email: string
}

/** Accounts made by the running test; `afterEach` removes their data. */
let testUsers: TestUser[] = []

/** Signs up a fresh account with a public profile and leaves it signed in. */
async function newUser(label: string): Promise<TestUser> {
  const email = `${label}-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const credential = await createUserWithEmailAndPassword(auth, email, PASSWORD)
  const user = { uid: credential.user.uid, email }
  testUsers.push(user)

  await setDoc(doc(db, 'users', user.uid), {
    name: `Tester ${label}`,
    avatarUrl: null,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return user
}

async function signInAs(user: TestUser): Promise<void> {
  await signOut(auth)
  await signInWithEmailAndPassword(auth, user.email, PASSWORD)
}

function webpImage(fill: number): ImageToUpload {
  const bytes = new Uint8Array(8 * 1024).fill(fill)
  const processed: ProcessedImage = {
    main: new Blob([bytes], { type: 'image/webp' }),
    thumb: new Blob([bytes.slice(0, 2 * 1024)], { type: 'image/webp' }),
    width: 800,
    height: 600,
    mimeType: 'image/webp',
    extension: 'webp',
  }
  return { processed }
}

function input(userId: string): CreateListingInput {
  return {
    userId,
    title: `Akcje właściciela ${RUN_ID}`,
    description: 'Ogłoszenie z testu integracyjnego edycji i usuwania.',
    price: 120,
    category: 'home',
    condition: 'good',
  }
}

/** The fields the edit form sends: no `userId`, which never changes. */
function editInput(title: string) {
  return {
    title,
    description: 'Ogłoszenie z testu integracyjnego edycji i usuwania.',
    price: 120,
    category: 'home' as const,
    condition: 'good' as const,
  }
}

function pathsOf(listing: Listing): string[] {
  return listing.images.flatMap((image) => [image.path, image.thumbPath]).sort()
}

async function ownListing(owner: TestUser, photos = 2): Promise<Listing> {
  await signInAs(owner)
  return createListing(
    input(owner.uid),
    Array.from({ length: photos }, (_, i) => webpImage(10 + i)),
  )
}

async function rawDoc(id: string) {
  const snap = await getDoc(doc(db, 'listings', id))
  return snap.exists() ? snap.data() : null
}

beforeAll(() => {
  app = initializeApp(
    { apiKey: 'demo-api-key', projectId: PROJECT_ID, storageBucket: BUCKET },
    `integration-owner-${RUN_ID}`,
  )

  auth = getAuth(app)
  db = getFirestore(app)
  storage = getStorage(app)

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)

  vi.mocked(getFirebaseDb).mockReturnValue(db)
  vi.mocked(getFirebaseStorage).mockReturnValue(storage)
})

beforeEach(() => {
  testUsers = []
})

afterEach(async () => {
  await signOut(auth).catch(() => {})
  await deleteTestUsersData(testUsers.map((user) => user.uid))
})

afterAll(async () => {
  await deleteApp(app)
})

describe('editing an own listing', () => {
  it('saves fields and photos in the form order and removes dropped photos from Storage', async () => {
    const owner = await newUser('owner')
    const created = await ownListing(owner)
    const [first, second] = created.images
    const before = await rawDoc(created.id)

    const updated = await updateListing(
      created.id,
      editInput('Zmieniony tytuł ogłoszenia'),
      {
        kept: [second],
        added: [webpImage(99)],
        removed: [first],
        // The new photo becomes the main one.
        order: [
          { kind: 'added', index: 0 },
          { kind: 'kept', id: second.id },
        ],
      },
    )

    expect(updated.title).toBe('Zmieniony tytuł ogłoszenia')
    expect(updated.images).toHaveLength(2)
    expect(updated.images[1]).toEqual(second)
    const added = updated.images[0]
    expect(added.id).not.toBe(first.id)

    const after = await rawDoc(created.id)
    expect(after?.images).toEqual([added, second])
    expect(after?.userId).toBe(owner.uid)
    expect((after?.createdAt as Timestamp).isEqual(before?.createdAt as Timestamp)).toBe(true)
    expect((after?.updatedAt as Timestamp).toMillis()).toBeGreaterThan(
      (before?.updatedAt as Timestamp).toMillis(),
    )

    // The dropped photo is gone, the kept and the new one are there.
    expect(await filesOf(owner.uid)).toEqual(pathsOf(updated))
  })

  it('keeps the document and every old photo when the save is rejected', async () => {
    const owner = await newUser('owner')
    const created = await ownListing(owner)
    const filesBefore = await filesOf(owner.uid)

    // A stale photo list (the second photo is neither kept nor removed, as
    // after an edit in another tab): rejected before anything is uploaded.
    await expect(
      updateListing(created.id, editInput('Nowy tytuł'), {
        kept: [created.images[0]],
        added: [webpImage(50)],
        removed: [],
      }),
    ).rejects.toThrow()

    expect((await rawDoc(created.id))?.title).toBe(created.title)
    expect(await filesOf(owner.uid)).toEqual(filesBefore)
  })
})

describe('"sold" status', () => {
  it('lets the owner mark the listing as sold and bring it back', async () => {
    const owner = await newUser('owner')
    const created = await ownListing(owner, 1)

    await setListingSold(created.id, true)
    expect((await rawDoc(created.id))?.isSold).toBe(true)

    await setListingSold(created.id, false)
    expect((await rawDoc(created.id))?.isSold).toBe(false)
  })
})

describe('deleting an own listing', () => {
  it('removes the document and all of its photos', async () => {
    const owner = await newUser('owner')
    const created = await ownListing(owner)
    expect(await filesOf(owner.uid)).toHaveLength(4)

    await deleteListing(created)

    expect(await rawDoc(created.id)).toBeNull()
    expect(await filesOf(owner.uid)).toEqual([])
  })

  it('leaves the owner\'s other listings and their photos alone', async () => {
    const owner = await newUser('owner')
    const kept = await ownListing(owner, 1)
    const removed = await ownListing(owner, 1)

    await deleteListing(removed)

    expect(await rawDoc(kept.id)).not.toBeNull()
    expect(await filesOf(owner.uid)).toEqual(pathsOf(kept))
  })

  it('removes photos added in another tab, even from an out-of-date copy', async () => {
    const owner = await newUser('owner')
    const pageCopy = await ownListing(owner, 1)

    // Another tab replaces the photo after this page loaded the listing.
    await updateListing(pageCopy.id, editInput(pageCopy.title), {
      kept: [],
      added: [webpImage(42)],
      removed: pageCopy.images,
    })
    expect(await filesOf(owner.uid)).toHaveLength(2)

    await deleteListing(pageCopy)

    expect(await rawDoc(pageCopy.id)).toBeNull()
    expect(await filesOf(owner.uid)).toEqual([])
  })

  it('treats a listing already deleted in another tab as deleted', async () => {
    const owner = await newUser('owner')
    const listing = await ownListing(owner, 1)
    await deleteDoc(doc(db, 'listings', listing.id))

    await expect(deleteListing(listing)).resolves.toBeUndefined()

    expect(await filesOf(owner.uid)).toEqual([])
  })
})

describe('another user', () => {
  async function foreignListing(): Promise<{ owner: TestUser; listing: Listing; files: string[] }> {
    const owner = await newUser('owner')
    const listing = await ownListing(owner)
    const files = await filesOf(owner.uid)
    await newUser('other') // signed in as the other user from here on
    return { owner, listing, files }
  }

  it('cannot edit the listing or add photos to it', async () => {
    const { owner, listing, files } = await foreignListing()

    await expect(
      updateListing(listing.id, editInput('Przejęte ogłoszenie'), {
        kept: listing.images,
        added: [],
        removed: [],
      }),
    ).rejects.toThrow()
    await expect(
      updateListing(listing.id, editInput('Przejęte ogłoszenie'), {
        kept: listing.images,
        added: [webpImage(77)],
        removed: [],
      }),
    ).rejects.toThrow()

    expect((await rawDoc(listing.id))?.title).toBe(listing.title)
    expect(await filesOf(owner.uid)).toEqual(files)
  })

  it('cannot change the "sold" status', async () => {
    const { listing } = await foreignListing()

    await expect(setListingSold(listing.id, true)).rejects.toThrow()
    expect((await rawDoc(listing.id))?.isSold).toBe(false)
  })

  it('cannot delete the listing or its photos', async () => {
    const { owner, listing, files } = await foreignListing()

    await expect(deleteListing(listing)).rejects.toThrow()

    expect(await rawDoc(listing.id)).not.toBeNull()
    expect(await filesOf(owner.uid)).toEqual(files)
  })

  it('is stopped by the Rules when writing directly, bypassing the app', async () => {
    const { owner, listing, files } = await foreignListing()
    const listingRef = doc(db, 'listings', listing.id)

    await expect(
      updateDoc(listingRef, { isSold: true, updatedAt: serverTimestamp() }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(
      updateDoc(listingRef, { title: 'Przejęte', updatedAt: serverTimestamp() }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(deleteDoc(listingRef)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(deleteObject(ref(storage, listing.images[0].path))).rejects.toMatchObject({
      code: 'storage/unauthorized',
    })

    expect(await rawDoc(listing.id)).not.toBeNull()
    expect(await filesOf(owner.uid)).toEqual(files)
  })
})

describe('the owner writing directly', () => {
  it('cannot change who owns the listing or when it was created', async () => {
    const owner = await newUser('owner')
    const listing = await ownListing(owner, 1)
    const listingRef = doc(db, 'listings', listing.id)

    await expect(
      updateDoc(listingRef, { userId: 'someone-else', updatedAt: serverTimestamp() }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(
      updateDoc(listingRef, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(
      updateDoc(listingRef, { isSold: 'sold', updatedAt: serverTimestamp() }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})

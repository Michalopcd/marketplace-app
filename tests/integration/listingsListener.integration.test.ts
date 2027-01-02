/**
 * Issue #54 – real-time listings listeners against the local emulators
 * (Auth 9099, Firestore 8080, Storage 9199, project demo-now-marketplace).
 *
 * The owner writes through the real listings service from one app instance;
 * a second, signed-out app instance (another visitor's browser) listens with
 * `subscribeToListingsByIds` / `subscribeToUserListings`. So every change has to
 * travel through the emulator, not just the writer's local cache.
 *
 * Non-destructive: it never clears the emulators. The emulator may hold other
 * listings (manual testing, other runs), so checks look only at this run's
 * listings, and `afterEach` removes only this run's accounts and their data.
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
  doc,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore'
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'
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
  subscribeToListingsByIds,
  subscribeToUserListings,
  updateListing,
  type ImageToUpload,
  type ListingsSnapshot,
} from '../../src/services/listingsService'
import type { Listing } from '../../src/types/listing'
import type { ListingError } from '../../src/utils/listingErrors'
import { BUCKET, deleteTestUsersData, PROJECT_ID } from './emulatorAdmin'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'
const WAIT_MS = 15_000

let writerApp: FirebaseApp
let viewerApp: FirebaseApp
let auth: Auth
let writerDb: Firestore
let viewerDb: Firestore
let storage: FirebaseStorage

interface TestUser {
  uid: string
  email: string
}

let testUsers: TestUser[] = []
let stops: (() => void)[] = []

async function newUser(label: string): Promise<TestUser> {
  const email = `${label}-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const credential = await createUserWithEmailAndPassword(auth, email, PASSWORD)
  const user = { uid: credential.user.uid, email }
  testUsers.push(user)

  await setDoc(doc(writerDb, 'users', user.uid), {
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
  const bytes = new Uint8Array(4 * 1024).fill(fill)
  const processed: ProcessedImage = {
    main: new Blob([bytes], { type: 'image/webp' }),
    thumb: new Blob([bytes.slice(0, 1024)], { type: 'image/webp' }),
    width: 800,
    height: 600,
    mimeType: 'image/webp',
    extension: 'webp',
  }
  return { processed }
}

async function ownListing(owner: TestUser, title: string): Promise<Listing> {
  await signInAs(owner)
  return createListing(
    {
      userId: owner.uid,
      title,
      description: 'Ogłoszenie z testu integracyjnego listenerów.',
      price: 75,
      category: 'sports',
      condition: 'good',
    },
    [webpImage(20)],
  )
}

type Subscribe = (
  onNext: (snapshot: ListingsSnapshot) => void,
  onError: (error: ListingError) => void,
) => () => void

/**
 * Starts a listener on the viewer's app and lets the test wait for a snapshot
 * that matches. Stopped in `afterEach` if the test does not stop it.
 */
function listenAsViewer(subscribe: Subscribe) {
  const snapshots: ListingsSnapshot[] = []
  const errors: ListingError[] = []
  let waiters: { matches: (s: ListingsSnapshot) => boolean; resolve: (s: ListingsSnapshot) => void }[] = []

  vi.mocked(getFirebaseDb).mockReturnValueOnce(viewerDb)
  const stop = subscribe(
    (snapshot) => {
      snapshots.push(snapshot)
      waiters = waiters.filter((waiter) => {
        if (!waiter.matches(snapshot)) return true
        waiter.resolve(snapshot)
        return false
      })
    },
    (error) => errors.push(error),
  )
  stops.push(stop)

  /** Resolves with the first snapshot (already received or next) that matches. */
  function until(matches: (s: ListingsSnapshot) => boolean, what: string): Promise<ListingsSnapshot> {
    const received = snapshots.find(matches)
    if (received) return Promise.resolve(received)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`No snapshot with ${what} within ${WAIT_MS} ms (errors: ${errors.length})`))
      }, WAIT_MS)
      waiters.push({
        matches,
        resolve: (snapshot) => {
          clearTimeout(timer)
          resolve(snapshot)
        },
      })
    })
  }

  return { until, stop, snapshots, errors }
}

const find = (snapshot: ListingsSnapshot, id: string) =>
  snapshot.listings.find((listing) => listing.id === id)

beforeAll(() => {
  writerApp = initializeApp(
    { apiKey: 'demo-api-key', projectId: PROJECT_ID, storageBucket: BUCKET },
    `integration-listener-writer-${RUN_ID}`,
  )
  viewerApp = initializeApp(
    { apiKey: 'demo-api-key', projectId: PROJECT_ID },
    `integration-listener-viewer-${RUN_ID}`,
  )

  auth = getAuth(writerApp)
  writerDb = getFirestore(writerApp)
  viewerDb = getFirestore(viewerApp)
  storage = getStorage(writerApp)

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(writerDb, '127.0.0.1', 8080)
  connectFirestoreEmulator(viewerDb, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)

  vi.mocked(getFirebaseStorage).mockReturnValue(storage)
})

beforeEach(() => {
  testUsers = []
  stops = []
  // The services write as the signed-in owner; `listenAsViewer` swaps in the viewer once.
  vi.mocked(getFirebaseDb).mockReturnValue(writerDb)
})

afterEach(async () => {
  for (const stop of stops) stop()
  await signOut(auth).catch(() => {})
  await deleteTestUsersData(testUsers.map((user) => user.uid))
})

afterAll(async () => {
  await deleteApp(writerApp)
  await deleteApp(viewerApp)
})

describe('subscribeToListingsByIds', () => {
  it("delivers another user's edit, sold and delete without a reload, and only the listings asked for", async () => {
    const owner = await newUser('owner')
    const created = await ownListing(owner, `Rower ${RUN_ID}`)
    await ownListing(owner, `Kask ${RUN_ID}`)
    // Exactly as many ids as FAVORITES asks for at a time; all but one do not exist.
    const ids = [created.id, ...Array.from({ length: 19 }, (_, i) => `missing-${RUN_ID}-${i}`)]
    const viewer = listenAsViewer((next, error) => subscribeToListingsByIds(ids, next, error))
    const added = await viewer.until((s) => find(s, created.id) !== undefined, 'the new listing')
    expect(added.listings).toHaveLength(1)
    expect(find(added, created.id)).toMatchObject({
      title: `Rower ${RUN_ID}`,
      userId: owner.uid,
      isSold: false,
    })

    await updateListing(
      created.id,
      {
        title: `Rower po zmianie ${RUN_ID}`,
        description: 'Ogłoszenie z testu integracyjnego listenerów.',
        price: 80,
        category: 'sports',
        condition: 'good',
      },
      {
        kept: created.images,
        added: [],
        removed: [],
        order: created.images.map((image) => ({ kind: 'kept' as const, id: image.id })),
      },
    )
    const edited = await viewer.until(
      (s) => find(s, created.id)?.title === `Rower po zmianie ${RUN_ID}`,
      'the edited title',
    )
    expect(find(edited, created.id)?.price).toBe(80)

    await setListingSold(created.id, true)
    await viewer.until((s) => find(s, created.id)?.isSold === true, 'the sold status')

    await deleteListing(created)
    await viewer.until((s) => !s.fromCache && find(s, created.id) === undefined, 'the deletion')

    expect(viewer.errors).toEqual([])
  })

  it('stops delivering after unsubscribe', async () => {
    const owner = await newUser('owner')
    const created = await ownListing(owner, `Hantle ${RUN_ID}`)
    const byId: Subscribe = (next, error) => subscribeToListingsByIds([created.id], next, error)
    const stopped = listenAsViewer(byId)
    await stopped.until((s) => find(s, created.id) !== undefined, 'the listing')

    stopped.stop()
    const deliveredBeforeStop = stopped.snapshots.length

    await setListingSold(created.id, true)
    // A fresh listener sees the change, so the server has it; the stopped one got nothing.
    const fresh = listenAsViewer(byId)
    await fresh.until((s) => find(s, created.id)?.isSold === true, 'the sold status')

    expect(stopped.snapshots).toHaveLength(deliveredBeforeStop)
  })
})

describe('subscribeToUserListings', () => {
  it("delivers only that user's listings, in real time", async () => {
    const anna = await newUser('anna')
    const piotr = await newUser('piotr')
    const annas = await ownListing(anna, `Anna ${RUN_ID}`)
    const piotrs = await ownListing(piotr, `Piotr ${RUN_ID}`)

    const viewer = listenAsViewer((next, error) => subscribeToUserListings(anna.uid, next, error))
    const first = await viewer.until(
      (s) => !s.fromCache && find(s, annas.id) !== undefined,
      "Anna's listing",
    )
    expect(first.listings.every((listing) => listing.userId === anna.uid)).toBe(true)
    expect(find(first, piotrs.id)).toBeUndefined()

    const second = await ownListing(anna, `Anna druga ${RUN_ID}`)
    const both = await viewer.until((s) => find(s, second.id) !== undefined, "Anna's new listing")
    expect(both.listings.map((listing) => listing.id).sort()).toEqual([annas.id, second.id].sort())
  })
})

/**
 * Listings CRUD (Issue #37) against the local Auth and Firestore emulators
 * (project demo-now-marketplace). Storage is mocked here.
 *
 * Non-destructive: the emulators are shared with manual testing, so no test
 * clears Firestore. Every test signs up its own accounts, and `afterEach`
 * removes only the listings, profiles and accounts of those accounts.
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
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore'
import { type UploadTask } from 'firebase/storage'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { ListingImage } from '../../src/types/listing'
import type { UploadListingImageResult } from '../../src/services/storageService'
import { BUCKET, deleteTestUsersData, listingIdsOf, PROJECT_ID } from './emulatorAdmin'

vi.mock('../../src/services/firebase', () => ({
  isFirestoreAvailable: () => true,
  currentUserId: () => null,
}))
vi.mock('../../src/services/firestore/db', () => ({ getFirebaseDb: vi.fn() }))

vi.mock('../../src/services/storageService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/storageService')>()

  return {
    ...actual,
    uploadListingImage: vi.fn(),
    deleteListingFolder: vi.fn().mockResolvedValue(undefined),
    deleteListingImages: vi.fn().mockResolvedValue(undefined),
  }
})

import { getFirebaseDb } from '../../src/services/firestore/db'
import {
  createListing,
  deleteListing,
  getListing,
  getUserListings,
  ListingPartiallyDeletedError,
  setListingSold,
  updateListing,
  type CreateListingInput,
  type ImageChanges,
  type ImageToUpload,
} from '../../src/services/listingsService'
import {
  deleteListingFolder,
  deleteListingImages,
  uploadListingImage,
} from '../../src/services/storageService'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'

let app: FirebaseApp
let db: Firestore
let auth: Auth

interface TestUser {
  uid: string
  email: string
}

/** Accounts made by the running test; `afterEach` removes their data. */
let testUsers: TestUser[] = []

/** Signs up a fresh account for this test only and leaves it signed in. */
async function newUser(label: string): Promise<TestUser> {
  const email = `${label}-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const credential = await createUserWithEmailAndPassword(auth, email, PASSWORD)
  const user = { uid: credential.user.uid, email }
  testUsers.push(user)
  return user
}

async function signInAs(user: TestUser): Promise<void> {
  await signOut(auth)
  await signInWithEmailAndPassword(auth, user.email, PASSWORD)
}

function makeImage(
  userId: string,
  listingId: string,
  imgId: string,
): ListingImage {
  const path = `users/${userId}/listings/${listingId}/${imgId}.webp`
  const thumbPath = `users/${userId}/listings/${listingId}/${imgId}_thumb.webp`
  // The same form as the address returned by getDownloadURL(); the rules check it (Issue #80).
  const downloadUrl = (file: string) =>
    `http://127.0.0.1:9199/v0/b/${BUCKET}/o/${encodeURIComponent(file)}?alt=media&token=test-token`

  return {
    id: imgId,
    path,
    thumbPath,
    url: downloadUrl(path),
    thumbUrl: downloadUrl(thumbPath),
    width: 800,
    height: 600,
  }
}

function makeUploadResult(
  userId: string,
  listingId: string,
  index: number,
): UploadListingImageResult {
  const imgId = `int-${RUN_ID}-img-${index}`

  return {
    image: makeImage(userId, listingId, imgId),
    mainTask: undefined as unknown as UploadTask,
    thumbTask: undefined as unknown as UploadTask,
  }
}

function setupUploadMock(): void {
  let callCount = 0

  vi.mocked(uploadListingImage).mockImplementation(
    async (userId: string, listingId: string) => {
      callCount++
      return makeUploadResult(userId, listingId, callCount)
    },
  )
}

function validInput(userId: string): CreateListingInput {
  return {
    userId,
    title: 'Integration Test Listing',
    description: 'A valid description for integration testing.',
    price: 49.99,
    category: 'electronics',
    condition: 'good',
  }
}

function dummyImage(): ImageToUpload {
  return {
    processed: {
      main: new Blob(['fake-main'], { type: 'image/webp' }),
      thumb: new Blob(['fake-thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp',
      extension: 'webp',
    },
  }
}

async function createUserProfile(uid: string): Promise<void> {
  await setDoc(doc(db, 'users', uid), {
    name: `Test User ${uid.slice(0, 6)}`,
    avatarUrl: null,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

/** A signed-in owner with a public profile: the usual starting point. */
async function ownerWithProfile(): Promise<TestUser> {
  const owner = await newUser('owner')
  await createUserProfile(owner.uid)
  return owner
}

beforeAll(() => {
  app = initializeApp(
    {
      apiKey: 'fake-api-key',
      projectId: PROJECT_ID,
    },
    `integration-crud-${RUN_ID}`,
  )

  db = getFirestore(app)
  auth = getAuth(app)

  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', {
    disableWarnings: true,
  })

  vi.mocked(getFirebaseDb).mockReturnValue(db)
})

afterAll(async () => {
  await signOut(auth).catch(() => {})
  await deleteApp(app)
})

beforeEach(() => {
  testUsers = []

  vi.mocked(uploadListingImage).mockReset()
  vi.mocked(deleteListingFolder).mockReset().mockResolvedValue(undefined)
  vi.mocked(deleteListingImages).mockReset().mockResolvedValue(undefined)
})

afterEach(async () => {
  await signOut(auth).catch(() => {})
  await deleteTestUsersData(testUsers.map((user) => user.uid))
})

// ── CREATE ────────────────────────────────────────────────────

describe('createListing', () => {
  it('creates a listing for authenticated user with profile', async () => {
    const owner = await ownerWithProfile()

    setupUploadMock()

    const result = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    expect(result.id).toBeDefined()
    expect(result.userId).toBe(owner.uid)
    expect(result.title).toBe('Integration Test Listing')
    expect(result.price).toBe(49.99)
    expect(result.isSold).toBe(false)
    expect(result.images).toHaveLength(1)

    const snap = await getDoc(doc(db, 'listings', result.id))

    expect(snap.exists()).toBe(true)
    expect(snap.data()?.userId).toBe(owner.uid)
    expect(snap.data()?.title).toBe('Integration Test Listing')
  })

  it('rejects creation by unauthenticated user', async () => {
    const owner = await ownerWithProfile()
    await signOut(auth)

    setupUploadMock()

    await expect(
      createListing(validInput(owner.uid), [dummyImage()]),
    ).rejects.toThrow()
  })

  it('rejects creation without user profile', async () => {
    const owner = await newUser('owner')

    setupUploadMock()

    await expect(
      createListing(validInput(owner.uid), [dummyImage()]),
    ).rejects.toThrow()
  })

  it('cleans up uploaded images after Firestore write failure', async () => {
    // No profile: the Firestore Rules reject the document after the upload.
    const owner = await newUser('owner')

    const capturedPaths: string[] = []

    vi.mocked(uploadListingImage).mockImplementation(
      async (userId: string, listingId: string) => {
        const result = makeUploadResult(userId, listingId, 1)

        capturedPaths.push(
          result.image.path,
          result.image.thumbPath,
        )

        return result
      },
    )

    await expect(
      createListing(validInput(owner.uid), [dummyImage()]),
    ).rejects.toThrow()

    expect(vi.mocked(deleteListingImages)).toHaveBeenCalledWith(
      capturedPaths,
    )
  })
})

// ── GET ───────────────────────────────────────────────────────

describe('getListing', () => {
  it('reads an existing listing', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    await signOut(auth)

    const fetched = await getListing(created.id)

    expect(fetched).not.toBeNull()
    expect(fetched!.id).toBe(created.id)
    expect(fetched!.title).toBe('Integration Test Listing')
    expect(fetched!.userId).toBe(owner.uid)
  })

  it('returns null for nonexistent listing', async () => {
    const result = await getListing(`missing-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}`)

    expect(result).toBeNull()
  })
})

// ── getUserListings ───────────────────────────────────────────

describe('getUserListings', () => {
  it('returns only listings for the given user', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    await createListing(validInput(owner.uid), [dummyImage()])
    await createListing(
      { ...validInput(owner.uid), title: 'Second listing title' },
      [dummyImage()],
    )

    const other = await newUser('other')
    await createUserProfile(other.uid)
    setupUploadMock()

    await createListing(validInput(other.uid), [dummyImage()])

    const ownerListings = await getUserListings(owner.uid)
    const otherListings = await getUserListings(other.uid)

    expect(ownerListings).toHaveLength(2)
    expect(otherListings).toHaveLength(1)

    for (const listing of ownerListings) {
      expect(listing.userId).toBe(owner.uid)
    }
  })
})

// ── UPDATE ────────────────────────────────────────────────────

describe('updateListing', () => {
  it('updates own listing', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    const changes: ImageChanges = {
      kept: created.images,
      added: [],
      removed: [],
    }

    const updated = await updateListing(
      created.id,
      {
        title: 'Updated Title Here',
        description: 'Updated description for integration test.',
        price: 79.99,
        category: 'electronics',
        condition: 'new',
      },
      changes,
    )

    expect(updated.title).toBe('Updated Title Here')
    expect(updated.price).toBe(79.99)
    expect(updated.condition).toBe('new')
  })

  it('rejects update of another user listing', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    await newUser('other')

    const changes: ImageChanges = {
      kept: created.images,
      added: [],
      removed: [],
    }

    await expect(
      updateListing(
        created.id,
        {
          title: 'Hacked Title!!!!!',
          description: 'Hacked description for testing.',
          price: 1,
          category: 'electronics',
          condition: 'new',
        },
        changes,
      ),
    ).rejects.toThrow()

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.data()?.title).toBe('Integration Test Listing')
  })
})

// ── TOGGLE SOLD ───────────────────────────────────────────────

describe('setListingSold', () => {
  it('marks listing as sold', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    expect(created.isSold).toBe(false)

    await setListingSold(created.id, true)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.data()?.isSold).toBe(true)
  })

  it('restores listing to available', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    await setListingSold(created.id, true)
    await setListingSold(created.id, false)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.data()?.isSold).toBe(false)
  })
})

// ── DELETE ─────────────────────────────────────────────────────

describe('deleteListing', () => {
  it('deletes own listing', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    await deleteListing(created)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.exists()).toBe(false)
  })

  it('rejects deletion of another user listing', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    await newUser('other')

    await expect(deleteListing(created)).rejects.toThrow()

    await signInAs(owner)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.exists()).toBe(true)
  })

  it('handles partial deletion (storage failure after doc delete)', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(
      validInput(owner.uid),
      [dummyImage()],
    )

    vi.mocked(deleteListingFolder).mockRejectedValue(
      new Error('Storage unavailable'),
    )

    await expect(deleteListing(created)).rejects.toThrow(
      ListingPartiallyDeletedError,
    )

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.exists()).toBe(false)
  })
})

// ── VALIDATION CONSISTENCY ────────────────────────────────────

describe('validation consistency with Firestore rules', () => {
  it('rejects listing with title too short', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(owner.uid), title: 'AB' },
        [dummyImage()],
      ),
    ).rejects.toThrow(/tytuł/i)
  })

  it('rejects listing with description too short', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(owner.uid), description: 'Too short' },
        [dummyImage()],
      ),
    ).rejects.toThrow(/opis/i)
  })

  it('rejects listing with invalid price', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(owner.uid), price: 0 },
        [dummyImage()],
      ),
    ).rejects.toThrow(/cena/i)
  })

  it('rejects listing with no images', async () => {
    const owner = await ownerWithProfile()

    await expect(
      createListing(validInput(owner.uid), []),
    ).rejects.toThrow(/zdjęć/i)
  })

  it('accepts fashion listing with valid subcategory and size', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const result = await createListing(
      {
        ...validInput(owner.uid),
        category: 'fashion',
        subcategory: 'women',
        size: 'M',
      },
      [dummyImage()],
    )

    expect(result.category).toBe('fashion')
    expect(result.subcategory).toBe('women')
    expect(result.size).toBe('M')

    const snap = await getDoc(doc(db, 'listings', result.id))

    expect(snap.data()?.category).toBe('fashion')
    expect(snap.data()?.subcategory).toBe('women')
  })

  it('rejects fashion listing without subcategory', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(owner.uid), category: 'fashion' },
        [dummyImage()],
      ),
    ).rejects.toThrow(/podkategori/i)
  })
})

// ── CLEAN-UP SCOPE ────────────────────────────────────────────

describe('clean-up scope', () => {
  it('removes the listings of the accounts the test created', async () => {
    const owner = await ownerWithProfile()
    setupUploadMock()

    const created = await createListing(validInput(owner.uid), [dummyImage()])

    expect(await listingIdsOf(owner.uid)).toEqual([created.id])

    await deleteTestUsersData([owner.uid])
    testUsers = []

    expect(await listingIdsOf(owner.uid)).toEqual([])
  })
})

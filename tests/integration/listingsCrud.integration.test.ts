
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

vi.mock('../../src/services/firebase', () => ({
  getFirebaseDb: vi.fn(),
  isFirestoreAvailable: vi.fn().mockReturnValue(true),
}))

vi.mock('../../src/services/storageService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/storageService')>()

  return {
    ...actual,
    uploadListingImage: vi.fn(),
    deleteListingFolder: vi.fn().mockResolvedValue(undefined),
    deleteListingImages: vi.fn().mockResolvedValue(undefined),
  }
})

import { getFirebaseDb } from '../../src/services/firebase'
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

const PROJECT_ID = 'demo-now-marketplace'
const RUN_ID = crypto.randomUUID().slice(0, 8)

let app: FirebaseApp
let db: Firestore
let auth: Auth

const OWNER_EMAIL = `owner-${RUN_ID}@test.integration`
const OTHER_EMAIL = `other-${RUN_ID}@test.integration`
const PASSWORD = 'Test123456!'

let ownerUid: string
let otherUid: string

function makeImage(
  userId: string,
  listingId: string,
  imgId: string,
): ListingImage {
  return {
    id: imgId,
    path: `users/${userId}/listings/${listingId}/${imgId}.webp`,
    thumbPath: `users/${userId}/listings/${listingId}/${imgId}_thumb.webp`,
    url: `http://127.0.0.1:9199/v0/b/${PROJECT_ID}.appspot.com/o/${imgId}.webp`,
    thumbUrl: `http://127.0.0.1:9199/v0/b/${PROJECT_ID}.appspot.com/o/${imgId}_thumb.webp`,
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

async function clearFirestore(): Promise<void> {
  await fetch(
    `http://127.0.0.1:8080/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' },
  )
}

beforeAll(async () => {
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

  const ownerCred = await createUserWithEmailAndPassword(
    auth,
    OWNER_EMAIL,
    PASSWORD,
  )

  ownerUid = ownerCred.user.uid

  await signOut(auth)

  const otherCred = await createUserWithEmailAndPassword(
    auth,
    OTHER_EMAIL,
    PASSWORD,
  )

  otherUid = otherCred.user.uid

  await signOut(auth)
})

afterAll(async () => {
  await signOut(auth).catch(() => {})
  await deleteApp(app)
})

beforeEach(async () => {
  await clearFirestore()

  vi.mocked(uploadListingImage).mockReset()
  vi.mocked(deleteListingFolder).mockReset().mockResolvedValue(undefined)
  vi.mocked(deleteListingImages).mockReset().mockResolvedValue(undefined)
})

afterEach(async () => {
  await signOut(auth).catch(() => {})
})

// ── CREATE ────────────────────────────────────────────────────

describe('createListing', () => {
  it('creates a listing for authenticated user with profile', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)

    setupUploadMock()

    const result = await createListing(
      validInput(ownerUid),
      [dummyImage()],
    )

    expect(result.id).toBeDefined()
    expect(result.userId).toBe(ownerUid)
    expect(result.title).toBe('Integration Test Listing')
    expect(result.price).toBe(49.99)
    expect(result.isSold).toBe(false)
    expect(result.images).toHaveLength(1)

    const snap = await getDoc(doc(db, 'listings', result.id))

    expect(snap.exists()).toBe(true)
    expect(snap.data()?.userId).toBe(ownerUid)
    expect(snap.data()?.title).toBe('Integration Test Listing')
  })

  it('rejects creation by unauthenticated user', async () => {
    setupUploadMock()

    await expect(
      createListing(validInput(ownerUid), [dummyImage()]),
    ).rejects.toThrow()
  })

  it('rejects creation without user profile', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)

    setupUploadMock()

    await expect(
      createListing(validInput(ownerUid), [dummyImage()]),
    ).rejects.toThrow()
  })

  it('cleans up uploaded images after Firestore write failure', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)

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
      createListing(validInput(ownerUid), [dummyImage()]),
    ).rejects.toThrow()

    expect(vi.mocked(deleteListingImages)).toHaveBeenCalledWith(
      capturedPaths,
    )
  })
})

// ── GET ───────────────────────────────────────────────────────

describe('getListing', () => {
  it('reads an existing listing', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
      [dummyImage()],
    )

    await signOut(auth)

    const fetched = await getListing(created.id)

    expect(fetched).not.toBeNull()
    expect(fetched!.id).toBe(created.id)
    expect(fetched!.title).toBe('Integration Test Listing')
    expect(fetched!.userId).toBe(ownerUid)
  })

  it('returns null for nonexistent listing', async () => {
    const result = await getListing('nonexistent-listing-id')

    expect(result).toBeNull()
  })
})

// ── getUserListings ───────────────────────────────────────────

describe('getUserListings', () => {
  it('returns only listings for the given user', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    await createListing(validInput(ownerUid), [dummyImage()])
    await createListing(
      { ...validInput(ownerUid), title: 'Second listing title' },
      [dummyImage()],
    )

    await signOut(auth)
    await signInWithEmailAndPassword(auth, OTHER_EMAIL, PASSWORD)
    await createUserProfile(otherUid)
    setupUploadMock()

    await createListing(validInput(otherUid), [dummyImage()])

    const ownerListings = await getUserListings(ownerUid)
    const otherListings = await getUserListings(otherUid)

    expect(ownerListings).toHaveLength(2)
    expect(otherListings).toHaveLength(1)

    for (const listing of ownerListings) {
      expect(listing.userId).toBe(ownerUid)
    }
  })
})

// ── UPDATE ────────────────────────────────────────────────────

describe('updateListing', () => {
  it('updates own listing', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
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
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
      [dummyImage()],
    )

    await signOut(auth)
    await signInWithEmailAndPassword(auth, OTHER_EMAIL, PASSWORD)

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
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
      [dummyImage()],
    )

    expect(created.isSold).toBe(false)

    await setListingSold(created.id, true)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.data()?.isSold).toBe(true)
  })

  it('restores listing to available', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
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
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
      [dummyImage()],
    )

    await deleteListing(created)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.exists()).toBe(false)
  })

  it('rejects deletion of another user listing', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
      [dummyImage()],
    )

    await signOut(auth)
    await signInWithEmailAndPassword(auth, OTHER_EMAIL, PASSWORD)

    await expect(deleteListing(created)).rejects.toThrow()

    await signOut(auth)
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)

    const snap = await getDoc(doc(db, 'listings', created.id))

    expect(snap.exists()).toBe(true)
  })

  it('handles partial deletion (storage failure after doc delete)', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const created = await createListing(
      validInput(ownerUid),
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
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(ownerUid), title: 'AB' },
        [dummyImage()],
      ),
    ).rejects.toThrow(/tytuł/i)
  })

  it('rejects listing with description too short', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(ownerUid), description: 'Too short' },
        [dummyImage()],
      ),
    ).rejects.toThrow(/opis/i)
  })

  it('rejects listing with invalid price', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(ownerUid), price: 0 },
        [dummyImage()],
      ),
    ).rejects.toThrow(/cena/i)
  })

  it('rejects listing with no images', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)

    await expect(
      createListing(validInput(ownerUid), []),
    ).rejects.toThrow(/zdjęć/i)
  })

  it('accepts fashion listing with valid subcategory and size', async () => {
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    const result = await createListing(
      {
        ...validInput(ownerUid),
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
    await signInWithEmailAndPassword(auth, OWNER_EMAIL, PASSWORD)
    await createUserProfile(ownerUid)
    setupUploadMock()

    await expect(
      createListing(
        { ...validInput(ownerUid), category: 'fashion' },
        [dummyImage()],
      ),
    ).rejects.toThrow(/podkategori/i)
  })
})

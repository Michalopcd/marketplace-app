import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  setupFirestoreEnv,
  serverTimestamp,
  type RulesTestEnvironment,
} from './helpers'

// A separate emulator project for every run: `clearFirestore()` empties only
// this project, so it can never touch the app's data (demo-now-marketplace)
// or another run's data.
const PROJECT_ID = `demo-rules-firestore-${crypto.randomUUID().slice(0, 6)}`
let env: RulesTestEnvironment

beforeAll(async () => { env = await setupFirestoreEnv(PROJECT_ID) })
afterAll(async () => {
  await env?.clearFirestore()
  await env?.cleanup()
})
beforeEach(async () => { await env.clearFirestore() })

// ── Factories ───────────────────────────────────────────────────────

function validUserData() {
  return {
    name: 'Jan Kowalski',
    avatarUrl: null,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
}

function validListingData(userId: string, listingId: string) {
  return {
    userId,
    title: 'Test listing title',
    description: 'A valid test description for a listing.',
    price: 99.99,
    category: 'electronics',
    condition: 'good',
    images: [validImage(userId, listingId, 'img-1')],
    isSold: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
}

function validFashionListing(userId: string, listingId: string) {
  return {
    ...validListingData(userId, listingId),
    category: 'fashion',
    subcategory: 'women',
    size: 'M',
  }
}

function validImage(userId: string, listingId: string, imgId: string) {
  return {
    id: imgId,
    path: `users/${userId}/listings/${listingId}/${imgId}.webp`,
    thumbPath: `users/${userId}/listings/${listingId}/${imgId}_thumb.webp`,
    url: `https://storage.example.com/${imgId}.webp`,
    thumbUrl: `https://storage.example.com/${imgId}_thumb.webp`,
    width: 640,
    height: 800,
  }
}

async function createUserProfile(uid: string) {
  const admin = env.authenticatedContext(uid).firestore()
  await admin.collection('users').doc(uid).set(validUserData())
}

// ── /users ──────────────────────────────────────────────────────────

describe('/users/{uid}', () => {
  describe('read', () => {
    it('allows anonymous read', async () => {
      await createUserProfile('alice')
      const db = env.unauthenticatedContext().firestore()
      await assertSucceeds(db.collection('users').doc('alice').get())
    })
  })

  describe('create', () => {
    it('allows owner to create their profile', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertSucceeds(db.collection('users').doc('alice').set(validUserData()))
    })

    it('rejects creating someone else\'s profile', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('bob').set(validUserData()))
    })

    it('rejects unauthenticated user', async () => {
      const db = env.unauthenticatedContext().firestore()
      await assertFails(db.collection('users').doc('alice').set(validUserData()))
    })

    it('rejects profile with email field', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        email: 'alice@example.com',
      }))
    })

    it('rejects name shorter than 2 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        name: 'A',
      }))
    })

    it('rejects name longer than 50 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        name: 'A'.repeat(51),
      }))
    })

    it('accepts name of exactly 2 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertSucceeds(db.collection('users').doc('alice').set({
        ...validUserData(),
        name: 'AB',
      }))
    })

    it('accepts name of exactly 50 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertSucceeds(db.collection('users').doc('alice').set({
        ...validUserData(),
        name: 'A'.repeat(50),
      }))
    })

    it('accepts optional location within limit', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertSucceeds(db.collection('users').doc('alice').set({
        ...validUserData(),
        location: 'Warszawa',
      }))
    })

    it('rejects location longer than 60 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        location: 'A'.repeat(61),
      }))
    })

    // ── avatarUrl / bio validation ──
    it('rejects avatarUrl as string on create', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        avatarUrl: 'https://evil.com/avatar.jpg',
      }))
    })

    it('rejects avatarUrl as number on create', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        avatarUrl: 42,
      }))
    })

    it('rejects bio as number on create', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        bio: 123,
      }))
    })

    it('rejects bio longer than 500 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').set({
        ...validUserData(),
        bio: 'A'.repeat(501),
      }))
    })

    it('accepts bio of exactly 500 characters', async () => {
      const db = env.authenticatedContext('alice').firestore()
      await assertSucceeds(db.collection('users').doc('alice').set({
        ...validUserData(),
        bio: 'A'.repeat(500),
      }))
    })
  })

  describe('update', () => {
    it('allows owner to update their profile', async () => {
      await createUserProfile('alice')
      const db = env.authenticatedContext('alice').firestore()
      await assertSucceeds(db.collection('users').doc('alice').update({
        name: 'Alice Updated',
        updatedAt: serverTimestamp(),
      }))
    })

    it('rejects updating someone else\'s profile', async () => {
      await createUserProfile('alice')
      const db = env.authenticatedContext('bob').firestore()
      await assertFails(db.collection('users').doc('alice').update({
        name: 'Hacked',
        updatedAt: serverTimestamp(),
      }))
    })

    it('rejects avatarUrl as string on update', async () => {
      await createUserProfile('alice')
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').update({
        avatarUrl: 'https://evil.com/avatar.jpg',
        updatedAt: serverTimestamp(),
      }))
    })

    it('rejects bio as boolean on update', async () => {
      await createUserProfile('alice')
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').update({
        bio: true,
        updatedAt: serverTimestamp(),
      }))
    })

    it('rejects bio longer than 500 characters on update', async () => {
      await createUserProfile('alice')
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').update({
        bio: 'A'.repeat(501),
        updatedAt: serverTimestamp(),
      }))
    })
  })

  describe('delete', () => {
    it('rejects deleting a profile', async () => {
      await createUserProfile('alice')
      const db = env.authenticatedContext('alice').firestore()
      await assertFails(db.collection('users').doc('alice').delete())
    })
  })
})

// ── /listings ───────────────────────────────────────────────────────

describe('/listings/{listingId}', () => {
  const OWNER = 'seller-1'
  const LISTING_ID = 'listing-test-1'

  async function createListingAsOwner(data?: Record<string, unknown>) {
    await createUserProfile(OWNER)
    const db = env.authenticatedContext(OWNER).firestore()
    await db.collection('listings').doc(LISTING_ID).set(
      data ?? validListingData(OWNER, LISTING_ID),
    )
  }

  describe('read', () => {
    it('allows anonymous read', async () => {
      await createListingAsOwner()
      const db = env.unauthenticatedContext().firestore()
      await assertSucceeds(db.collection('listings').doc(LISTING_ID).get())
    })
  })

  describe('create', () => {
    it('allows authenticated user with profile to create a listing', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).set(validListingData(OWNER, LISTING_ID)),
      )
    })

    it('rejects unauthenticated user', async () => {
      const db = env.unauthenticatedContext().firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set(validListingData(OWNER, LISTING_ID)),
      )
    })

    it('rejects when userId != auth.uid', async () => {
      await createUserProfile(OWNER)
      await createUserProfile('other')
      const db = env.authenticatedContext('other').firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set(validListingData(OWNER, LISTING_ID)),
      )
    })

    it('rejects when user profile does not exist', async () => {
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set(validListingData(OWNER, LISTING_ID)),
      )
    })

    // ── Title limits ──
    it('rejects title shorter than 3 characters', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          title: 'AB',
        }),
      )
    })

    it('rejects title longer than 100 characters', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          title: 'A'.repeat(101),
        }),
      )
    })

    // ── Description limits ──
    it('rejects description shorter than 10 characters', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          description: 'Short',
        }),
      )
    })

    it('rejects description longer than 5000 characters', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          description: 'A'.repeat(5001),
        }),
      )
    })

    // ── Price limits ──
    it('rejects price below 0.01', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          price: 0,
        }),
      )
    })

    it('rejects price above 999999.99', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          price: 1_000_000,
        }),
      )
    })

    it('accepts price 0.01 (minimum boundary)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          price: 0.01,
        }),
      )
    })

    it('accepts price 19.99 (IEEE 754 safe)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc('listing-1999').set({
          ...validListingData(OWNER, 'listing-1999'),
          price: 19.99,
        }),
      )
    })

    it('accepts price 999999.99 (maximum boundary)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc('listing-max').set({
          ...validListingData(OWNER, 'listing-max'),
          price: 999999.99,
        }),
      )
    })

    it('rejects price with 3 decimal places (12.555)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          price: 12.555,
        }),
      )
    })

    it('rejects price as string', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          price: '19.99' as unknown as number,
        }),
      )
    })

    // ── Fashion category rules ──
    it('rejects fashion listing without subcategory', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          category: 'fashion',
        }),
      )
    })

    it('rejects subcategory on non-fashion category', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          category: 'electronics',
          subcategory: 'women',
        }),
      )
    })

    it('rejects size on non-fashion category', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          category: 'electronics',
          size: 'M',
        }),
      )
    })

    it('rejects non-string size on fashion listing', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validFashionListing(OWNER, LISTING_ID),
          size: 42,
        }),
      )
    })

    it('accepts valid fashion listing with size from subcategory list', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).set(
          validFashionListing(OWNER, LISTING_ID),
        ),
      )
    })

    it('accepts fashion listing without size (optional)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      const listing = validFashionListing(OWNER, LISTING_ID)
      delete (listing as Record<string, unknown>).size
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).set(listing),
      )
    })

    it('rejects invalid size for women subcategory', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validFashionListing(OWNER, LISTING_ID),
          subcategory: 'women',
          size: '999XYZ',
        }),
      )
    })

    it('rejects invalid size for kids subcategory', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc('listing-kids-inv').set({
          ...validFashionListing(OWNER, 'listing-kids-inv'),
          subcategory: 'kids',
          size: 'XXL',
        }),
      )
    })

    it('accepts kids size from kids list', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).set({
          ...validFashionListing(OWNER, LISTING_ID),
          subcategory: 'kids',
          size: '98',
        }),
      )
    })

    // ── Images ──
    it('rejects 0 images', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [],
        }),
      )
    })

    it('rejects 11 images', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      const images = Array.from({ length: 11 }, (_, i) =>
        validImage(OWNER, LISTING_ID, `img-${i}`),
      )
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images,
        }),
      )
    })

    it('rejects image path in another user\'s folder (first image)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            ...validImage(OWNER, LISTING_ID, 'img-1'),
            path: `users/other-user/listings/${LISTING_ID}/img-1.webp`,
          }],
        }),
      )
    })

    it('rejects image path in another user\'s folder (second image)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [
            validImage(OWNER, LISTING_ID, 'img-1'),
            {
              ...validImage(OWNER, LISTING_ID, 'img-2'),
              path: `users/other-user/listings/${LISTING_ID}/img-2.webp`,
            },
          ],
        }),
      )
    })

    it('rejects invalid thumbPath in another user\'s folder', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            ...validImage(OWNER, LISTING_ID, 'img-1'),
            thumbPath: `users/other-user/listings/${LISTING_ID}/img-1_thumb.webp`,
          }],
        }),
      )
    })

    it('rejects image missing required fields', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{ id: 'img-1', path: `users/${OWNER}/listings/${LISTING_ID}/img-1.webp` }],
        }),
      )
    })

    it('rejects image with extra field (keys.size != 7)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            ...validImage(OWNER, LISTING_ID, 'img-1'),
            extraField: 'nope',
          }],
        }),
      )
    })

    it('rejects image with only 3 fields (keys.size != 7)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            id: 'img-1',
            path: `users/${OWNER}/listings/${LISTING_ID}/img-1.webp`,
            thumbPath: `users/${OWNER}/listings/${LISTING_ID}/img-1_thumb.webp`,
          }],
        }),
      )
    })

    it('rejects image with wrong field names (7 keys but not the right ones)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            id: 'img-1',
            path: `users/${OWNER}/listings/${LISTING_ID}/img-1.webp`,
            thumbPath: `users/${OWNER}/listings/${LISTING_ID}/img-1_thumb.webp`,
            url: 'https://storage.example.com/img-1.webp',
            thumbUrl: 'https://storage.example.com/img-1_thumb.webp',
            wrongField1: 640,
            wrongField2: 800,
          }],
        }),
      )
    })

    it('rejects image with string width', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            ...validImage(OWNER, LISTING_ID, 'img-1'),
            width: '640',
          }],
        }),
      )
    })

    it('rejects image with zero width', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            ...validImage(OWNER, LISTING_ID, 'img-1'),
            width: 0,
          }],
        }),
      )
    })

    it('rejects image with negative height', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images: [{
            ...validImage(OWNER, LISTING_ID, 'img-1'),
            height: -100,
          }],
        }),
      )
    })

    it('rejects update with invalid second image path', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).update({
          images: [
            validImage(OWNER, LISTING_ID, 'img-1'),
            {
              ...validImage(OWNER, LISTING_ID, 'img-2'),
              path: `users/attacker/listings/${LISTING_ID}/img-2.webp`,
            },
          ],
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('rejects 6th image with invalid path (uniform validation)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      const images = Array.from({ length: 6 }, (_, i) =>
        validImage(OWNER, LISTING_ID, `img-${i}`),
      )
      images[5] = {
        ...validImage(OWNER, LISTING_ID, 'img-5'),
        path: `users/attacker/listings/${LISTING_ID}/img-5.webp`,
      }
      await assertFails(
        db.collection('listings').doc('listing-6th').set({
          ...validListingData(OWNER, 'listing-6th'),
          images,
        }),
      )
    })

    it('rejects 10th image with zero width (uniform validation)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      const images = Array.from({ length: 10 }, (_, i) =>
        validImage(OWNER, LISTING_ID, `img-${i}`),
      )
      images[9] = {
        ...validImage(OWNER, LISTING_ID, 'img-9'),
        width: 0,
      }
      await assertFails(
        db.collection('listings').doc('listing-10th').set({
          ...validListingData(OWNER, 'listing-10th'),
          images,
        }),
      )
    })

    it('accepts listing with 10 valid images', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      const images = Array.from({ length: 10 }, (_, i) =>
        validImage(OWNER, LISTING_ID, `img-${i}`),
      )
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          images,
        }),
      )
    })

    // ── isSold must be false on create ──
    it('rejects isSold: true on create', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          isSold: true,
        }),
      )
    })

    // ── Extra fields ──
    // keys().size() <= 12 allows up to 2 extra fields on non-fashion
    // (10 required + 2 optional fashion fields). Adding 3+ extra triggers deny.
    it('rejects listing with 3 extra fields (keys > 12)', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          extra1: 'nope',
          extra2: 'nope',
          extra3: 'nope',
        }),
      )
    })

    // ── createdAt must be request.time ──
    it('rejects createdAt != request.time', async () => {
      await createUserProfile(OWNER)
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).set({
          ...validListingData(OWNER, LISTING_ID),
          createdAt: new Date('2020-01-01'),
        }),
      )
    })
  })

  describe('update', () => {
    it('allows owner to update their listing', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).update({
          title: 'Updated title!',
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('rejects updating another user\'s listing', async () => {
      await createListingAsOwner()
      await createUserProfile('attacker')
      const db = env.authenticatedContext('attacker').firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).update({
          title: 'Hacked title',
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('rejects changing userId', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).update({
          userId: 'different-user',
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('rejects changing createdAt', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).update({
          createdAt: new Date('2020-01-01'),
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('allows owner to toggle isSold to true', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).update({
          isSold: true,
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('allows owner to toggle isSold back to false', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await db.collection('listings').doc(LISTING_ID).update({
        isSold: true,
        updatedAt: serverTimestamp(),
      })
      await assertSucceeds(
        db.collection('listings').doc(LISTING_ID).update({
          isSold: false,
          updatedAt: serverTimestamp(),
        }),
      )
    })

    it('rejects isSold as string on update', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertFails(
        db.collection('listings').doc(LISTING_ID).update({
          isSold: 'sold',
          updatedAt: serverTimestamp(),
        }),
      )
    })
  })

  describe('delete', () => {
    it('allows owner to delete their listing', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext(OWNER).firestore()
      await assertSucceeds(db.collection('listings').doc(LISTING_ID).delete())
    })

    it('rejects deleting another user\'s listing', async () => {
      await createListingAsOwner()
      const db = env.authenticatedContext('attacker').firestore()
      await assertFails(db.collection('listings').doc(LISTING_ID).delete())
    })

    it('rejects unauthenticated delete', async () => {
      await createListingAsOwner()
      const db = env.unauthenticatedContext().firestore()
      await assertFails(db.collection('listings').doc(LISTING_ID).delete())
    })
  })
})

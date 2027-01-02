import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  serverTimestamp,
  setupFirestoreEnv,
  type RulesTestEnvironment,
} from './helpers'

/**
 * Issue #80 – who may do what (owner, another user, guest) and data a modified
 * client could try to store. Complements firestore.test.ts with the cases that
 * were missing there. Own emulator project, see firestore.test.ts.
 */
const PROJECT_ID = `demo-rules-access-${crypto.randomUUID().slice(0, 6)}`
const OWNER = 'user-1'
const OTHER = 'user-2'
const LISTING = 'listing-1'
const ORIGIN = 'http://127.0.0.1:9199/v0/b/demo-now-marketplace.firebasestorage.app/o/'

let env: RulesTestEnvironment

beforeAll(async () => { env = await setupFirestoreEnv(PROJECT_ID) })
afterAll(async () => {
  await env?.clearFirestore()
  await env?.cleanup()
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()
const guest = () => env.unauthenticatedContext().firestore()
/** Every kind of visitor, by name. */
const visitor = { owner: () => as(OWNER), 'another user': () => as(OTHER), guest }

function profile() {
  return { name: 'Jan Kowalski', avatarUrl: null, bio: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
}

function downloadUrl(path: string, origin = ORIGIN) {
  return `${origin}${encodeURIComponent(path)}?alt=media&token=6f1b9f0e-0000-4000-8000-000000000000`
}

function image(id: string, listingId = LISTING, uid = OWNER): Record<string, unknown> {
  const path = `users/${uid}/listings/${listingId}/${id}.webp`
  const thumbPath = `users/${uid}/listings/${listingId}/${id}_thumb.webp`
  return { id, path, thumbPath, url: downloadUrl(path), thumbUrl: downloadUrl(thumbPath), width: 640, height: 800 }
}

const tenImages = () => Array.from({ length: 10 }, (_, i) => image(crypto.randomUUID().slice(0, 35) + i))

function listing(changes: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    userId: OWNER,
    title: 'Lampa stołowa',
    description: 'Lampa w bardzo dobrym stanie.',
    price: 99.99,
    category: 'home',
    condition: 'good',
    images: [image('img-1')],
    searchTokens: ['la', 'lam', 'lampa', '=lamp'],
    isSold: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...changes,
  }
}

const fashion = { category: 'fashion', subcategory: 'women', size: 'M' }
const create = (data: Record<string, unknown>, id = LISTING) => as(OWNER).collection('listings').doc(id).set(data)
const update = (changes: Record<string, unknown>, db = as(OWNER)) =>
  db.collection('listings').doc(LISTING).update({ updatedAt: serverTimestamp(), ...changes })

beforeEach(async () => {
  await env.clearFirestore()
  await as(OWNER).collection('users').doc(OWNER).set(profile())
})

describe('/users/{uid} access', () => {
  it.each(Object.entries(visitor))('%s can read one public profile', async (_, db) => {
    await assertSucceeds(db().collection('users').doc(OWNER).get())
  })

  it.each(Object.entries(visitor))('%s cannot list all profiles', async (_, db) => {
    await assertFails(db().collection('users').get())
  })

  it.each(Object.entries(visitor))('%s cannot delete a profile', async (_, db) => {
    await assertFails(db().collection('users').doc(OWNER).delete())
  })
})

describe('/listings/{listingId} access', () => {
  beforeEach(async () => { await create(listing()) })

  it.each(Object.entries(visitor))('%s can read one listing and the list', async (_, db) => {
    await assertSucceeds(db().collection('listings').doc(LISTING).get())
    await assertSucceeds(db().collection('listings').where('userId', '==', OWNER).limit(20).get())
  })

  it.each([['another user', () => as(OTHER)], ['guest', guest]] as const)(
    '%s cannot edit, sell, take over or delete it',
    async (_, db) => {
      await assertFails(update({ title: 'Przejęte ogłoszenie' }, db()))
      await assertFails(update({ isSold: true }, db()))
      await assertFails(update({ userId: OTHER }, db()))
      await assertFails(db().collection('listings').doc(LISTING).delete())
    },
  )
})

describe('/listings/{listingId} data', () => {
  it.each([
    ['one unknown field', { verified: true }],
    ['two unknown fields', { verified: true, promoted: true }],
    ['an unknown field on a fashion listing', { ...fashion, size: 'M', verified: true }],
    ['an unknown field in place of the size', { category: 'fashion', subcategory: 'women', verified: true }],
  ])('rejects %s, on create and on update', async (_, extra) => {
    await assertFails(create(listing(extra)))
    await assertSucceeds(create(listing()))
    await assertFails(update(extra))
  })

  it.each([
    ['another website', { url: 'https://evil.example/tracker.webp' }],
    ['another website in the thumbnail', { thumbUrl: 'https://evil.example/tracker.webp' }],
    ['a script URL', { url: 'javascript:alert(1)' }],
    ['the storage address hidden in a query', { url: `https://evil.example/?${downloadUrl('users/user-1/listings/listing-1/a.webp')}` }],
    ['another bucket', { url: downloadUrl('users/user-1/listings/listing-1/a.webp', ORIGIN.replace('demo-now', 'evil')) }],
    ["another user's folder", { url: downloadUrl('users/user-2/listings/listing-1/a.webp') }],
    ["another listing's folder", { url: downloadUrl('users/user-1/listings/listing-2/a.webp') }],
    ['a number', { url: 5 }],
    ['null', { thumbUrl: null }],
  ])('rejects a photo address pointing to %s', async (_, changes) => {
    await assertFails(create(listing({ images: [{ ...image('img-1'), ...changes }] })))
  })

  it.each([
    ['id that is a number', { id: 5 }],
    ['id with unsafe characters', { id: '../x' }],
    ['path that only starts in the right folder', { path: 'users/user-1/listings/listing-1/../../x.webp' }],
    ["path in another listing's folder", { path: 'users/user-1/listings/listing-2/a.webp' }],
    ["thumbnail path in another listing's folder", { thumbPath: 'users/user-1/listings/listing-2/a_thumb.webp' }],
    ['path to another file type', { path: 'users/user-1/listings/listing-1/a.html' }],
    ['fractional width', { width: 1.5 }],
    // Issue #84: the id, both files and both addresses must name the same photo.
    ['id of another photo', { id: 'img-2' }],
    ['id that is only part of the file name', { id: 'img' }],
    ['id with an alternative that matches anything', { id: 'img-1|.*|x' }],
    ['id that is a wildcard', { id: '.*' }],
    ['id with a line break', { id: 'img-1\n' }],
    ['empty id', { id: '' }],
    ['path to another photo', { path: 'users/user-1/listings/listing-1/img-2.webp' }],
    ['path to the thumbnail', { path: 'users/user-1/listings/listing-1/img-1_thumb.webp' }],
    ['thumbnail path to the large photo', { thumbPath: 'users/user-1/listings/listing-1/img-1.webp' }],
    ['address of another photo', { url: downloadUrl('users/user-1/listings/listing-1/img-2.webp') }],
    ['thumbnail address of another photo', { thumbUrl: downloadUrl('users/user-1/listings/listing-1/img-2_thumb.webp') }],
  ])('rejects a photo with an %s', async (_, changes) => {
    await assertFails(create(listing({ images: [{ ...image('img-1'), ...changes }] })))
  })

  it('checks the photo address on update and in the last of ten photos', async () => {
    const bad = { ...image('bad'), url: 'https://evil.example/tracker.webp' }
    await assertFails(create(listing({ images: [...tenImages().slice(0, 9), bad] })))
    await assertSucceeds(create(listing()))
    await assertFails(update({ images: [bad] }))
  })

  // Issue #84: the words the listing is found by.
  it('needs search tokens in a new listing', async () => {
    const without = listing()
    delete without.searchTokens
    await assertFails(create(without))
  })

  it.each([
    ['text', 'lampa'],
    ['an empty list', []],
    ['too many', Array.from({ length: 4001 }, (_, i) => String(i))],
    ['too much text', ['x'.repeat(40_001)]],
  ])('rejects search tokens that are %s', async (_, searchTokens) => {
    await assertFails(create(listing({ searchTokens })))
    await assertSucceeds(create(listing()))
    await assertFails(update({ searchTokens }))
  })

  it('a listing saved before search tokens can still be marked as sold and gets them on edit', async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      const old = listing()
      delete old.searchTokens
      await context.firestore().collection('listings').doc(LISTING).set(old)
    })
    await assertSucceeds(update({ isSold: true }))
    await assertSucceeds(update({ title: 'Lampa', searchTokens: ['lampa'] }))
  })

  it('rejects a listing id with pattern characters', async () => {
    await assertFails(create(listing({ images: [image('img-1', 'x.*')] }), 'x.*'))
  })

  it.each([
    ['width', { width: '640' }],
    ['height', { height: '800' }],
    ['both negative', { width: -640, height: -800 }],
    ['id', { id: ['a'] }],
    ['path', { path: ['users/user-1/listings/listing-1/a.webp'] }],
  ])('rejects a photo with a wrong type or value: %s', async (_, changes) => {
    await assertFails(create(listing({ images: [{ ...image('img-1'), ...changes }] })))
  })

  // The complete lists: the rule keeps them as a pattern.
  const SIZES = {
    women: 'XS S M L XL XXL 35 36 37 38 39 40 41 42',
    men: 'S M L XL XXL 3XL 39 40 41 42 43 44 45 46 47',
    kids:
      '56 62 68 74 80 86 92 98 104 110 116 122 128 134 140 146 152 158 164 ' +
      '19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38',
  }
  const ALL_SIZES = [...new Set(Object.values(SIZES).join(' ').split(' '))]

  it.each(Object.entries(SIZES))('accepts exactly the sizes of %s', async (subcategory, sizes) => {
    const allowed = new Set(sizes.split(' '))
    for (const [i, size] of [...ALL_SIZES, '', '18', '48', 'M ', 'm', 'women M'].entries()) {
      const id = `size-${i}`
      const write = create(listing({ category: 'fashion', subcategory, size, images: [image('img-1', id)] }), id)
      await (allowed.has(size) ? assertSucceeds(write) : assertFails(write))
    }
  })

  // Issue #84: one photo is WebP or JPEG as a whole, so the address always names the stored file.
  it.each(['path', 'thumbPath', 'url', 'thumbUrl'])('rejects a photo whose %s alone has the other extension', async (field) => {
    const photo = image('img-1')
    await assertFails(create(listing({ images: [{ ...photo, [field]: String(photo[field]).replace('.webp', '.jpg') }] })))
  })

  it('accepts a JPEG photo', async () => {
    const jpeg = Object.fromEntries(
      Object.entries(image('img-1')).map(([key, value]) => [key, typeof value === 'string' ? value.replace('.webp', '.jpg') : value]),
    )
    await assertSucceeds(create(listing({ images: [jpeg] })))
  })

  // The local rules know only the emulators: the cloud belongs to the production variant (Issue #84).
  it('rejects photos from the real Storage', async () => {
    const cloud = 'https://firebasestorage.googleapis.com/v0/b/now-marketplace.firebasestorage.app/o/'
    const photo = image('img-1')
    const urls = { url: downloadUrl(String(photo.path), cloud), thumbUrl: downloadUrl(String(photo.thumbPath), cloud) }
    await assertFails(create(listing({ images: [{ ...photo, ...urls }] })))
  })

  it('accepts photos from the Storage emulator of npm run dev:local', async () => {
    const dev = 'http://127.0.0.1:9198/v0/b/demo-now-marketplace-local.firebasestorage.app/o/'
    const photo = image('img-1')
    const urls = { url: downloadUrl(String(photo.path), dev), thumbUrl: downloadUrl(String(photo.thumbPath), dev) }
    await assertSucceeds(create(listing({ images: [{ ...photo, ...urls }] })))
  })

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('accepts %i photos on create and on edit', async (count) => {
    const images = tenImages().slice(0, count)
    await assertSucceeds(create(listing({ images })))
    await assertSucceeds(update({ title: 'Lampa po zmianie', images: tenImages().slice(0, count) }))
    await assertSucceeds(update({ isSold: true }))
    await assertSucceeds(as(OWNER).collection('listings').doc('fashion').set(
      listing({ ...fashion, images: images.map((_, i) => image(`img-${i}`, 'fashion')) }),
    ))
  })

  it('checks every photo position', async () => {
    for (let position = 0; position < 10; position++) {
      const images = tenImages()
      images[position] = { ...images[position], url: 'https://evil.example/tracker.webp' }
      await assertFails(create(listing({ images })))
    }
  })

  // The count of fields alone would accept these: a required field swapped for an unknown one.
  it.each(Object.keys(listing()))('rejects an unknown field in place of %s', async (field) => {
    const data = listing()
    delete data[field]
    await assertFails(create({ ...data, unknown: true }))
  })

  it.each(Object.keys(image('img-1')))('rejects an unknown photo field in place of %s', async (field) => {
    const photo = image('img-1')
    delete photo[field]
    await assertFails(create(listing({ images: [{ ...photo, unknown: 'x' }] })))
  })

  it('rejects an eighth photo field', async () => {
    await assertFails(create(listing({ images: [{ ...image('img-1'), unknown: 'x' }] })))
  })

  // With photos of the new owner, so only the check of userId itself can reject it.
  it('never lets the owner hand a listing over to someone else', async () => {
    await assertSucceeds(create(listing()))
    await assertFails(update({ userId: OTHER, images: [image('img-1', LISTING, OTHER)] }))
  })

  // Both directions of rounding: 12.551 rounds down, 12.559 up.
  it.each([12.551, 12.554, 12.556, 12.559, 0.014])('rejects the price %d (more than 2 decimal places)', async (price) => {
    await assertFails(create(listing({ price })))
  })

  it('accepts the largest valid listing on create and update', async () => {
    const largest = {
      ...fashion,
      subcategory: 'kids',
      size: '38',
      price: 999999.99,
      title: 'x'.repeat(100),
      description: 'x'.repeat(5000),
    }
    const searchTokens = Array.from({ length: 4000 }, (_, i) => String(i).padStart(5, 'x'))
    Object.assign(largest, { searchTokens })
    await assertSucceeds(create(listing({ ...largest, images: tenImages() })))
    await assertSucceeds(update({ ...largest, images: tenImages(), isSold: true }))
  })

  it.each([
    ['title', { title: 'ab' }],
    ['description', { description: 'krótki' }],
    ['price', { price: -1 }],
    ['category', { category: 'cars' }],
    ['condition', { condition: 'broken' }],
    ['subcategory', { subcategory: 'women' }],
    ['photos', { images: [] }],
    ['old updatedAt', { updatedAt: new Date(0) }],
  ])('rejects an update with an invalid value: %s', async (_, changes) => {
    await assertSucceeds(create(listing()))
    await assertFails(update(changes))
  })
})

describe('everything else', () => {
  it.each(Object.entries(visitor))('%s cannot read or write an unknown collection', async (_, db) => {
    await assertFails(db().collection('admins').doc(OWNER).get())
    await assertFails(db().collection('admins').doc(OWNER).set({ admin: true }))
    await assertFails(db().collection('users').doc(OWNER).collection('private').doc('x').set({ a: 1 }))
  })
})

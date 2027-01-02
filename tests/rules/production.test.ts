import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { toProductionRules } from '../../scripts/productionRules.mjs'
import {
  assertFails,
  assertSucceeds,
  readRules,
  serverTimestamp,
  setupFirestoreEnv,
  type RulesTestEnvironment,
} from './helpers'

/**
 * Issue #84 – the production variant of firestore.rules, exactly as `npm run build:production`
 * writes it, for an invented bucket. It runs only in the Firestore emulator, in its own demo
 * project; nothing here contacts the cloud. Only the allowed photo address differs from the
 * local rules, which the other files test.
 */
const PROJECT_ID = `demo-rules-production-${crypto.randomUUID().slice(0, 6)}`
const BUCKET = 'sample-shop.firebasestorage.app'
const HOST = 'https://firebasestorage.googleapis.com'
const CLOUD = `${HOST}/v0/b/${BUCKET}/o/`
const OWNER = 'user-1'
const LISTING = 'listing-1'
const TOKEN = '6f1b9f0e-0000-4000-8000-000000000000'

let env: RulesTestEnvironment

beforeAll(async () => { env = await setupFirestoreEnv(PROJECT_ID, toProductionRules(readRules('firestore.rules'), BUCKET)) })
afterAll(async () => {
  await env?.clearFirestore()
  await env?.cleanup()
})

const owner = () => env.authenticatedContext(OWNER).firestore()
const link = (path: string, origin = CLOUD) => `${origin}${encodeURIComponent(path)}?alt=media&token=${TOKEN}`

function image(id: string, origin = CLOUD): Record<string, unknown> {
  const path = `users/${OWNER}/listings/${LISTING}/${id}.webp`
  const thumbPath = `users/${OWNER}/listings/${LISTING}/${id}_thumb.webp`
  return { id, path, thumbPath, url: link(path, origin), thumbUrl: link(thumbPath, origin), width: 640, height: 800 }
}

const save = (images: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
  owner().collection('listings').doc(LISTING).set({
    userId: OWNER,
    title: 'Lampa stołowa',
    description: 'Lampa w bardzo dobrym stanie.',
    price: 99.99,
    category: 'home',
    condition: 'good',
    images,
    searchTokens: ['la', 'lam', 'lampa', '=lamp'],
    isSold: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...extra,
  })

const setAvatar = (avatarUrl: unknown) =>
  owner().collection('users').doc(OWNER).update({ avatarUrl, updatedAt: serverTimestamp() })

/** Addresses that look like the allowed one but are not it. */
const FOREIGN_ORIGINS = [
  ['the E2E emulator', 'http://127.0.0.1:9199/v0/b/demo-now-marketplace.firebasestorage.app/o/'],
  ['the dev:local emulator', 'http://127.0.0.1:9198/v0/b/demo-now-marketplace-local.firebasestorage.app/o/'],
  ['the right bucket on an emulator', `http://127.0.0.1:9199/v0/b/${BUCKET}/o/`],
  ['another bucket', `${HOST}/v0/b/other-shop.firebasestorage.app/o/`],
  ['a bucket that only starts with the right name', `${HOST}/v0/b/${BUCKET}.evil/o/`],
  ['a bucket that only ends with the right name', `${HOST}/v0/b/evil-${BUCKET}/o/`],
  ['a bucket with another character in place of the dot', `${HOST}/v0/b/sample-shopXfirebasestorage.app/o/`],
  ['plain HTTP', `http://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/`],
  ['a host that only starts like Storage', `${HOST}.evil.example/v0/b/${BUCKET}/o/`],
  ['a host with another character in place of the dot', `https://firebasestorageXgoogleapis.com/v0/b/${BUCKET}/o/`],
  ['Storage hidden behind another website', `https://evil.example/${CLOUD}`],
  ['credentials before the host', `https://firebasestorage.googleapis.com@evil.example/v0/b/${BUCKET}/o/`],
] as const

beforeEach(async () => {
  await env.clearFirestore()
  await owner().collection('users').doc(OWNER).set({
    name: 'Jan Kowalski', avatarUrl: null, bio: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })
})

describe('production rules: listing photos', () => {
  it("accept the owner's photos from the production bucket; a guest can read them", async () => {
    await assertSucceeds(save([image('img-1')]))
    await assertSucceeds(env.unauthenticatedContext().firestore().collection('listings').doc(LISTING).get())
    await assertSucceeds(env.unauthenticatedContext().firestore().collection('listings').limit(20).get())
    await assertFails(env.unauthenticatedContext().firestore().collection('listings').get())
  })

  it('accept the largest listing with 10 photos (limit of 1000 expressions)', async () => {
    const images = Array.from({ length: 10 }, (_, i) => image(crypto.randomUUID().slice(0, 35) + i))
    const largest = {
      category: 'fashion', subcategory: 'kids', size: '38', price: 999999.99,
      title: 'x'.repeat(100), description: 'x'.repeat(5000),
    }
    await assertSucceeds(save(images, largest))
    await assertSucceeds(owner().collection('listings').doc(LISTING).update({ images, updatedAt: serverTimestamp() }))
  })

  it.each(FOREIGN_ORIGINS)('reject %s, in the photo and in the thumbnail', async (_, origin) => {
    const good = image('img-1')
    const bad = image('img-1', origin)
    await assertFails(save([{ ...good, url: bad.url }]))
    await assertFails(save([{ ...good, thumbUrl: bad.thumbUrl }]))
  })

  it.each([
    ["another user's folder", { url: link(`users/user-2/listings/${LISTING}/img-1.webp`) }],
    ["another listing's folder", { url: link(`users/${OWNER}/listings/listing-2/img-1.webp`) }],
    ['another photo', { url: link(`users/${OWNER}/listings/${LISTING}/img-2.webp`) }],
    ['the id of another photo', { id: 'img-2' }],
    ['no token', { url: link(`users/${OWNER}/listings/${LISTING}/img-1.webp`).split('&')[0] }],
    ['text after the token', { url: `${link(`users/${OWNER}/listings/${LISTING}/img-1.webp`)}&x=1` }],
  ])('reject %s', async (_, changes) => {
    await assertFails(save([{ ...image('img-1'), ...changes }]))
  })

  // Issue #84: one photo is WebP or JPEG as a whole, so the address always names the stored file.
  it.each(['path', 'thumbPath', 'url', 'thumbUrl'])('reject a photo whose %s alone has the other extension', async (field) => {
    const photo = image('img-1')
    await assertFails(save([{ ...photo, [field]: String(photo[field]).replace('.webp', '.jpg') }]))
  })

  it('accept a JPEG photo', async () => {
    const jpeg = Object.fromEntries(
      Object.entries(image('img-1')).map(([key, value]) => [key, typeof value === 'string' ? value.replace('.webp', '.jpg') : value]),
    )
    await assertSucceeds(save([jpeg]))
  })
})

describe('production rules: owner and fields', () => {
  it.each([
    ['an unknown listing field', [image('img-1')], { verified: true }],
    ['an unknown photo field', [{ ...image('img-1'), extra: 'x' }], {}],
    ["someone else's name on the listing", [image('img-1')], { userId: 'user-2' }],
  ])('reject %s', async (_, images, extra) => {
    await assertFails(save(images, extra))
  })

  it('reject edits and deletion by another user or a guest', async () => {
    await assertSucceeds(save([image('img-1')]))
    for (const context of [env.authenticatedContext('user-2'), env.unauthenticatedContext()]) {
      const listing = context.firestore().collection('listings').doc(LISTING)
      await assertFails(listing.update({ title: 'Przejęte', updatedAt: serverTimestamp() }))
      await assertFails(listing.delete())
    }
  })
})

describe('production rules: avatar', () => {
  const avatar = (uid: string) => `firestore:users/${uid}/avatar/photo?v=0b5e2f7c-1a2b-4c3d-8e9f-0123456789ab`

  it('accept the own photo in Firestore', async () => {
    await assertSucceeds(setAvatar(avatar(OWNER)))
    await assertSucceeds(setAvatar(null))
  })

  it("reject another user's photo and a file in Storage, also in the production bucket", async () => {
    await assertFails(setAvatar(avatar('user-2')))
    await assertFails(setAvatar(link(`users/${OWNER}/avatar/a1.webp`)))
  })
})

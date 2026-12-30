// Sample listings for the dev:local emulators (`npm run seed:local`).
//
// The data is the app's own sample catalogue (src/data/mockListings.ts, mockUsers.ts) with its
// local product photos (public/images/listings), so nothing comes from outside services.
// Every document has a fixed `seed-…` id: a second run finds it and skips it, and documents
// added by hand (random ids) are never read, changed or deleted.
//
// Safety: the target is fixed to the dev:local emulators (project demo-now-marketplace-local,
// 127.0.0.1, its own ports and hub). `assertLocalTarget` refuses anything else, including the
// E2E emulators, and the "demo-" project cannot reach a real Firebase project.
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mockListings } from '../src/data/mockListings.ts'
import { mockUsers } from '../src/data/mockUsers.ts'
import { searchTokens } from '../src/utils/searchText.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The dev:local emulators (.env.emulators, scripts/dev-local.mjs, firebase.local.json). */
export const LOCAL_TARGET = Object.freeze({
  projectId: 'demo-now-marketplace-local',
  bucket: 'demo-now-marketplace-local.firebasestorage.app',
  firestoreUrl: 'http://127.0.0.1:8081',
  storageUrl: 'http://127.0.0.1:9198',
  authUrl: 'http://127.0.0.1:9098',
  hubUrl: 'http://127.0.0.1:4401',
})

export const SEED_COUNT = 20
const PHOTO_WIDTH = 640
const PHOTO_HEIGHT = 800

/** Throws unless every part of `target` is the dev:local emulators. */
export function assertLocalTarget(target) {
  const problems = Object.entries(LOCAL_TARGET)
    .filter(([key, value]) => target[key] !== value)
    .map(([key]) => key)
  for (const key of ['firestoreUrl', 'storageUrl', 'authUrl', 'hubUrl']) {
    const host = URL.canParse(target[key]) ? new URL(target[key]).hostname : ''
    if (host !== '127.0.0.1' && !problems.includes(key)) problems.push(key)
  }
  if (!String(target.projectId).startsWith('demo-') && !problems.includes('projectId')) problems.push('projectId')
  if (problems.length > 0) {
    throw new Error(`Odmowa: seed działa tylko na lokalnych emulatorach dev:local (niezgodne: ${problems.join(', ')}).`)
  }
}

const seedId = (id) => `seed-${id}`

/** The sample listings, categories interleaved so that the first SEED_COUNT cover all of them. */
export function seedListings() {
  const byCategory = new Map()
  for (const listing of mockListings) {
    byCategory.set(listing.category, [...(byCategory.get(listing.category) ?? []), listing])
  }
  const queues = [...byCategory.values()]
  const picked = []
  while (picked.length < SEED_COUNT && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift()
      if (next && picked.length < SEED_COUNT) picked.push(next)
    }
  }

  return picked.map((listing) => {
    const id = seedId(listing.id)
    const userId = seedId(listing.userId)
    const photos = listing.images.map((image, index) => {
      const imageId = `img${index + 1}`
      return {
        id: imageId,
        file: join(root, 'public', image.url.replace(/^\//, '')),
        path: `users/${userId}/listings/${id}/${imageId}.webp`,
        thumbPath: `users/${userId}/listings/${id}/${imageId}_thumb.webp`,
      }
    })
    const seeded = {
      id,
      userId,
      title: listing.title,
      description: listing.description,
      price: listing.price,
      category: listing.category,
      condition: listing.condition,
      isSold: listing.isSold,
      createdAt: listing.createdAt,
      updatedAt: listing.updatedAt,
      photos,
    }
    if (listing.subcategory !== undefined) seeded.subcategory = listing.subcategory
    if (listing.size !== undefined) seeded.size = listing.size
    return seeded
  })
}

/** Public profiles (users/{uid}) of the sellers of the seeded listings: no e-mail (PublicUser). */
export function seedSellers() {
  const used = new Set(seedListings().map((listing) => listing.userId))
  return mockUsers
    .filter((user) => used.has(seedId(user.id)))
    .map((user) => ({
      id: seedId(user.id),
      fields: {
        name: user.name,
        avatarUrl: null,
        bio: user.bio,
        location: user.location ?? '',
        createdAt: new Date(user.createdAt),
        updatedAt: new Date(user.updatedAt),
      },
    }))
}

function firestoreValue(value) {
  if (value === null) return { nullValue: null }
  if (value instanceof Date) return { timestampValue: value.toISOString() }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(firestoreValue) } }
  return { mapValue: { fields: firestoreFields(value) } }
}

/** A plain object as Firestore REST `fields`. */
export function firestoreFields(object) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, firestoreValue(value)]))
}

/** The listing document as the app writes it (images with Storage paths and download URLs). */
export function listingFields(listing, uploaded) {
  const { photos: _photos, createdAt, updatedAt, ...rest } = listing
  return firestoreFields({
    ...rest,
    images: uploaded.map((photo) => ({
      id: photo.id,
      path: photo.path,
      thumbPath: photo.thumbPath,
      url: photo.url,
      thumbUrl: photo.thumbUrl,
      width: PHOTO_WIDTH,
      height: PHOTO_HEIGHT,
    })),
    searchTokens: searchTokens(listing.title, listing.description),
    createdAt: new Date(createdAt),
    updatedAt: new Date(updatedAt),
  })
}

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { deleteApp, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore'
import { connectStorageEmulator, getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage'
import {
  assertSafeEmulator,
  createAccount,
  deleteUserData,
  EMULATOR_URL,
  FIRESTORE_EMULATOR_URL,
  PROJECT_ID,
  readFile,
  STORAGE_BUCKET,
  STORAGE_EMULATOR_URL,
  webpInfo,
  type EmulatorAccount,
} from '../emulator'
import { searchTokens } from '../../src/utils/searchText'
import { closePages, expect, test as authTest } from './auth'

/**
 * Listing fixtures for E2E (Issue #41).
 *
 * - `ownListing`: a listing of `registeredUser` with two photos, written with
 *   the Firebase SDK signed in as that user, so the real Security Rules apply
 *   (no admin shortcut). `uniqueUser`'s teardown removes it with the
 *   account's other data.
 * - `otherUser`: a second account for permission checks; its own teardown
 *   removes it and its data.
 * - `createListingAs` / `updateListingAs` / `deleteListingAs`: changes made
 *   by the owner from another client (Issue #54), e.g. while a page listens.
 * Test photos are made while the test runs, never committed as binaries.
 */
export interface ListingPhoto {
  id: string
  path: string
  thumbPath: string
  url: string
  thumbUrl: string
  width: number
  height: number
}

export interface OwnListing {
  id: string
  userId: string
  title: string
  images: ListingPhoto[]
}

const SAMPLE_PHOTOS = ['listing-1.webp', 'listing-10.webp'].map((name) =>
  readFileSync(resolve(import.meta.dirname, '..', '..', 'public', 'images', 'listings', name)),
)

function hostAndPort(url: string): [string, number] {
  const { hostname, port } = new URL(url)
  return [hostname, Number(port)]
}

/** Listing fields a test may set; the defaults are those of `ownListing` (Issue #41). */
export interface ListingFields {
  description?: string
  price?: number
  category?: 'fashion' | 'electronics' | 'home' | 'sports' | 'other'
  /** Required with `fashion`, absent otherwise (Firestore Rules). */
  subcategory?: 'women' | 'men' | 'kids'
  condition?: 'new' | 'like-new' | 'good' | 'fair'
  /** Number of photos (sample photos repeat), 1–10. */
  photos?: number
}

interface OwnerClient {
  uid: string
  db: Firestore
  storage: ReturnType<typeof getStorage>
}

/** Runs `work` signed in as `owner` in a separate SDK client, so the real Security Rules apply. */
async function asOwner<T>(owner: EmulatorAccount, work: (client: OwnerClient) => Promise<T>): Promise<T> {
  assertSafeEmulator()
  const app = initializeApp(
    { apiKey: 'demo-api-key', projectId: PROJECT_ID, storageBucket: STORAGE_BUCKET },
    `e2e-${randomUUID()}`,
  )
  try {
    const auth = getAuth(app)
    const db = getFirestore(app)
    const storage = getStorage(app)
    connectAuthEmulator(auth, EMULATOR_URL, { disableWarnings: true })
    connectFirestoreEmulator(db, ...hostAndPort(FIRESTORE_EMULATOR_URL))
    connectStorageEmulator(storage, ...hostAndPort(STORAGE_EMULATOR_URL))

    const { user } = await signInWithEmailAndPassword(auth, owner.email, owner.password)
    return await work({ uid: user.uid, db, storage })
  } finally {
    await deleteApp(app)
  }
}

/** Writes a listing as `owner` through the SDK (rules apply), with a public profile first. */
export async function createListingAs(
  owner: EmulatorAccount,
  title: string,
  fields: ListingFields = {},
): Promise<OwnListing> {
  return asOwner(owner, (client) => writeListing(client, owner, title, fields))
}

/** Several listings of `owner` from one SDK client (e.g. more than a MARKETPLACE page). */
export async function createListingsAs(
  owner: EmulatorAccount,
  listings: readonly { title: string; fields?: ListingFields }[],
): Promise<OwnListing[]> {
  return asOwner(owner, async (client) => {
    const created: OwnListing[] = []
    for (const { title, fields = {} } of listings) {
      created.push(await writeListing(client, owner, title, fields))
    }
    return created
  })
}

/**
 * Many listings of `owner` saved in one write, so they share one creation time (rules apply).
 * The emulator queues every write for the tabs of earlier tests too, although they are closed:
 * a hundred separate writes late in a run used over 1 GB and ended in errors 500 (Issue #84).
 */
export async function createListingsAtOnceAs(
  owner: EmulatorAccount,
  listings: readonly { title: string; fields?: ListingFields }[],
): Promise<OwnListing[]> {
  return asOwner(owner, async (client) => {
    const batch = writeBatch(client.db)
    const created: OwnListing[] = []
    for (const { title, fields = {} } of listings) {
      created.push(await writeListing(client, owner, title, fields, (listing, data) => batch.set(listing, data)))
    }
    await batch.commit()
    return created
  })
}

/** Saves favorites of `user`, as their hearts do, in one write. */
export async function addFavoritesAs(user: EmulatorAccount, listingIds: readonly string[]): Promise<void> {
  await asOwner(user, async ({ uid, db }) => {
    const batch = writeBatch(db)
    for (const id of listingIds) batch.set(doc(db, 'users', uid, 'favorites', id), { createdAt: serverTimestamp() })
    await batch.commit()
  })
}

async function writeListing(
  { uid, db, storage }: OwnerClient,
  owner: EmulatorAccount,
  title: string,
  fields: ListingFields,
  save: (listing: DocumentReference, data: DocumentData) => unknown = setDoc,
): Promise<OwnListing> {
  // The rules require a profile before the first listing (US-4.2); created once,
  // since a second create would change `createdAt`, which the rules refuse.
  const profile = doc(db, 'users', uid)
  if (!(await getDoc(profile)).exists()) {
    await setDoc(profile, {
      name: owner.displayName,
      avatarUrl: null,
      bio: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  }

  const listingRef = doc(collection(db, 'listings'))
  const images: ListingPhoto[] = []
  const photos = Array.from(
    { length: fields.photos ?? SAMPLE_PHOTOS.length },
    (_, index) => SAMPLE_PHOTOS[index % SAMPLE_PHOTOS.length],
  )
  for (const bytes of photos) {
    const id = randomUUID()
    const path = `users/${uid}/listings/${listingRef.id}/${id}.webp`
    const thumbPath = `users/${uid}/listings/${listingRef.id}/${id}_thumb.webp`
    const main = await uploadBytes(ref(storage, path), bytes, { contentType: 'image/webp' })
    const thumb = await uploadBytes(ref(storage, thumbPath), bytes, { contentType: 'image/webp' })
    const { width, height } = webpInfo(bytes)
    images.push({
      id,
      path,
      thumbPath,
      url: await getDownloadURL(main.ref),
      thumbUrl: await getDownloadURL(thumb.ref),
      width,
      height,
    })
  }

  const description = fields.description ?? 'Ogłoszenie przygotowane przez test E2E (Issue #41).'
  await save(listingRef, {
    userId: uid,
    title,
    description,
    price: fields.price ?? 120,
    category: fields.category ?? 'home',
    ...(fields.subcategory ? { subcategory: fields.subcategory } : {}),
    condition: fields.condition ?? 'good',
    isSold: false,
    images,
    searchTokens: searchTokens(title, description),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return { id: listingRef.id, userId: uid, title, images }
}

/** Changes a listing as its owner from another client (rules apply). */
export async function updateListingAs(
  owner: EmulatorAccount,
  listingId: string,
  changes: { title?: string; price?: number; isSold?: boolean },
): Promise<void> {
  await asOwner(owner, async ({ db }) => {
    const listing = doc(db, 'listings', listingId)
    const found = changes.title === undefined
      ? {}
      : { searchTokens: searchTokens(changes.title, String((await getDoc(listing)).get('description'))) }
    await updateDoc(listing, { ...changes, ...found, updatedAt: serverTimestamp() })
  })
}

/** Deletes a listing document as its owner from another client; the photos go with the account's teardown. */
export async function deleteListingAs(owner: EmulatorAccount, listingId: string): Promise<void> {
  await asOwner(owner, ({ db }) => deleteDoc(doc(db, 'listings', listingId)))
}

interface ListingFixtures {
  ownListing: OwnListing
  otherUser: EmulatorAccount
}

export const test = authTest.extend<ListingFixtures>({
  ownListing: async ({ registeredUser }, use) => {
    await use(await createListingAs(registeredUser, `Lampa biurkowa ${randomUUID().slice(0, 6)}`))
    // registeredUser → uniqueUser teardown deletes the listing, its photos and the profile.
  },

  otherUser: async ({ context }, use) => {
    const account = await createAccount({
      email: `e2e-other-${randomUUID().replaceAll('-', '').slice(0, 16)}@example.test`,
      password: 'Sekret!2026',
      displayName: 'Inna Osoba',
    })
    await use(account)
    await closePages(context)
    await deleteUserData(account.localId)
  },
})

export { expect }

// ── Test photos, made in the page while the test runs ─────────────────────

/** A JPEG of the given size, drawn on a canvas in the page (a gradient, so the encoder has work to do). */
export async function makeJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ([w, h]) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('No 2D canvas')
      const gradient = ctx.createLinearGradient(0, 0, w, h)
      gradient.addColorStop(0, '#1f4d3a')
      gradient.addColorStop(1, '#f1c27d')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
      if (!blob) throw new Error('JPEG encoding failed')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    [width, height] as const,
  )
  return Buffer.from(base64, 'base64')
}

/** Text written into the EXIF of test photos; it must never reach Storage. */
export const EXIF_MARKER = 'NOW-E2E-EXIF-MARKER'

/**
 * Adds an EXIF block (APP1) to a JPEG: an image description with
 * EXIF_MARKER and GPS coordinates (50°3'N), as a phone camera would.
 */
export function withExif(jpeg: Buffer): Buffer {
  const marker = Buffer.from(`${EXIF_MARKER}\0`, 'ascii')
  const markerSize = marker.length + (marker.length % 2)
  const tiff = Buffer.alloc(8 + 30 + markerSize + 30 + 24)
  tiff.write('II', 0, 'ascii')
  tiff.writeUInt16LE(42, 2)
  tiff.writeUInt32LE(8, 4)

  const markerAt = 8 + 30
  const gpsAt = markerAt + markerSize
  const rationalsAt = gpsAt + 30

  // IFD0: ImageDescription and a pointer to the GPS IFD.
  tiff.writeUInt16LE(2, 8)
  tiff.writeUInt16LE(0x010e, 10)
  tiff.writeUInt16LE(2, 12)
  tiff.writeUInt32LE(marker.length, 14)
  tiff.writeUInt32LE(markerAt, 18)
  tiff.writeUInt16LE(0x8825, 22)
  tiff.writeUInt16LE(4, 24)
  tiff.writeUInt32LE(1, 26)
  tiff.writeUInt32LE(gpsAt, 30)
  tiff.writeUInt32LE(0, 34)
  marker.copy(tiff, markerAt)

  // GPS IFD: GPSLatitudeRef "N" and GPSLatitude 50/1, 3/1, 0/1.
  tiff.writeUInt16LE(2, gpsAt)
  tiff.writeUInt16LE(0x0001, gpsAt + 2)
  tiff.writeUInt16LE(2, gpsAt + 4)
  tiff.writeUInt32LE(2, gpsAt + 6)
  tiff.write('N\0', gpsAt + 10, 'ascii')
  tiff.writeUInt16LE(0x0002, gpsAt + 14)
  tiff.writeUInt16LE(5, gpsAt + 16)
  tiff.writeUInt32LE(3, gpsAt + 18)
  tiff.writeUInt32LE(rationalsAt, gpsAt + 22)
  tiff.writeUInt32LE(0, gpsAt + 26)
  ;[50, 1, 3, 1, 0, 1].forEach((value, i) => tiff.writeUInt32LE(value, rationalsAt + i * 4))

  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff])
  const app1 = Buffer.alloc(4)
  app1.writeUInt16BE(0xffe1, 0)
  app1.writeUInt16BE(payload.length + 2, 2)

  // Right after SOI and the JFIF (APP0) segment.
  expect(jpeg.readUInt16BE(0)).toBe(0xffd8)
  let insertAt = 2
  if (jpeg.readUInt16BE(2) === 0xffe0) insertAt = 4 + jpeg.readUInt16BE(4)
  return Buffer.concat([jpeg.subarray(0, insertAt), app1, payload, jpeg.subarray(insertAt)])
}

/** The start of an HEIC file (`ftypheic`): the app must refuse it with a clear message. */
export function heicFile(): Buffer {
  const bytes = Buffer.alloc(64)
  bytes.writeUInt32BE(0x1c, 0)
  bytes.write('ftypheic', 4, 'ascii')
  return bytes
}

/** A "JPEG" just over the 5 MB input limit; only its size matters. */
export function oversizedJpeg(): Buffer {
  const bytes = Buffer.alloc(5 * 1024 * 1024 + 1024)
  bytes.writeUInt32BE(0xffd8ffe0, 0)
  return bytes
}

// ── Checks on what reached Storage ─────────────────────────────────────────

export interface StoredPhoto {
  contentType: string
  width: number
  height: number
  chunks: string[]
  /** EXIF_MARKER or the GPS IFD tag bytes found anywhere in the file. */
  carriesExif: boolean
}

/** Downloads a stored photo from the Storage emulator and reads its header. */
export async function storedPhoto(path: string): Promise<StoredPhoto> {
  const { bytes, contentType } = await readFile(path)
  const { width, height, chunks } = webpInfo(bytes)
  const carriesExif =
    bytes.includes(Buffer.from(EXIF_MARKER, 'ascii')) || bytes.includes(Buffer.from('Exif\0\0', 'ascii'))
  return { contentType, width, height, chunks, carriesExif }
}

/** A listing document's `images` as typed photos. */
export function photosOf(document: Record<string, unknown> | null): ListingPhoto[] {
  expect(document, 'listing document').not.toBeNull()
  const images = document?.images
  expect(Array.isArray(images)).toBe(true)
  return images as ListingPhoto[]
}

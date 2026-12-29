/**
 * Issue #56 – profile and avatar against the local test emulators (Auth 9099,
 * Firestore 8080, Storage 9199, project demo-now-marketplace), with the real
 * users, avatar and Storage services and the real Security Rules. Only
 * `firebase.ts` and `firebaseStorage.ts` (this test's app instance) and `processImage`
 * are replaced (canvas is not available in Node).
 *
 * Proves what the unit tests cannot: the download URL the SDK really returns
 * passes the `avatarUrl` rule, and old files really leave Storage.
 *
 * Non-destructive: it never clears the emulators. Each test signs up its own
 * accounts, and `afterEach` removes only their profiles, files and accounts.
 * It never touches the npm run dev:local emulators (other ports and project).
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
  connectFirestoreEmulator,
  doc,
  getDoc,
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

vi.mock('../../src/services/imageService', () => ({ processImage: vi.fn() }))

import { removeAvatar, uploadAvatar } from '../../src/services/avatarService'
import { getFirebaseDb } from '../../src/services/firestore/db'
import { getFirebaseStorage } from '../../src/services/firebaseStorage'
import { processImage, type ProcessedImage } from '../../src/services/imageService'
import { getPublicUser, updateProfile } from '../../src/services/usersService'
import { BUCKET, deleteTestUsersData, filesOf, PROJECT_ID } from './emulatorAdmin'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'

let app: FirebaseApp
let auth: Auth
let db: Firestore
let storage: FirebaseStorage
let testUids: string[] = []

async function newUser(): Promise<string> {
  const email = `avatar-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const { user } = await createUserWithEmailAndPassword(auth, email, PASSWORD)
  testUids.push(user.uid)
  await setDoc(doc(db, 'users', user.uid), {
    name: 'Tester awatara',
    avatarUrl: null,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return user.uid
}

function processedAvatar(fill: number, extension: 'webp' | 'jpg' = 'webp'): ProcessedImage {
  const mimeType = extension === 'webp' ? 'image/webp' : 'image/jpeg'
  const bytes = new Uint8Array(4 * 1024).fill(fill)
  return {
    main: new Blob([bytes], { type: mimeType }),
    thumb: new Blob([bytes.slice(0, 1024)], { type: mimeType }),
    width: 400,
    height: 300,
    mimeType,
    extension,
  }
}

async function profileOf(uid: string) {
  return (await getDoc(doc(db, 'users', uid))).data()
}

const file = new File(['x'], 'avatar.png', { type: 'image/png' })

beforeAll(() => {
  app = initializeApp(
    { apiKey: 'demo-api-key', projectId: PROJECT_ID, storageBucket: BUCKET },
    `integration-avatar-${RUN_ID}`,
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
  testUids = []
})

afterEach(async () => {
  await signOut(auth).catch(() => {})
  await deleteTestUsersData(testUids)
})

afterAll(async () => {
  await deleteApp(app)
})

describe('profile avatar flow (Issue #56)', () => {
  it('uploads, replaces and removes the avatar, leaving no old files', async () => {
    const uid = await newUser()

    vi.mocked(processImage).mockResolvedValueOnce({ ok: true, image: processedAvatar(1) })
    const firstUrl = await uploadAvatar(uid, file)

    expect((await profileOf(uid))?.avatarUrl).toBe(firstUrl)
    const firstFiles = await filesOf(uid)
    expect(firstFiles).toHaveLength(1)
    expect(firstFiles[0]).toMatch(new RegExp(`^users/${uid}/avatar/[A-Za-z0-9_-]+\\.webp$`))
    expect((await fetch(firstUrl)).status).toBe(200)

    vi.mocked(processImage).mockResolvedValueOnce({ ok: true, image: processedAvatar(2, 'jpg') })
    const secondUrl = await uploadAvatar(uid, file)

    expect(secondUrl).not.toBe(firstUrl)
    expect((await profileOf(uid))?.avatarUrl).toBe(secondUrl)
    const secondFiles = await filesOf(uid)
    expect(secondFiles).toHaveLength(1)
    expect(secondFiles[0]).toMatch(/\.jpg$/)

    await removeAvatar(uid)

    expect((await profileOf(uid))?.avatarUrl).toBeNull()
    expect(await filesOf(uid)).toEqual([])
  })

  it('shows the avatar and bio in the public profile without the e-mail', async () => {
    const uid = await newUser()
    await updateProfile(uid, { name: '  Ola Tester ', bio: 'Lubię rowery.', location: 'Kraków' })
    vi.mocked(processImage).mockResolvedValueOnce({ ok: true, image: processedAvatar(3) })
    const url = await uploadAvatar(uid, file)

    const profile = await getPublicUser(uid)

    expect(profile).toMatchObject({ id: uid, name: 'Ola Tester', bio: 'Lubię rowery.', location: 'Kraków', avatarUrl: url })
    expect(JSON.stringify(profile)).not.toContain('@test.integration')

    await updateProfile(uid, { name: 'Ola Tester', bio: '', location: '' })
    expect(await profileOf(uid)).not.toHaveProperty('location')
  })

  it("rejects another user's avatar and leaves no file behind", async () => {
    const victim = await newUser()
    await signOut(auth)
    await newUser()

    vi.mocked(processImage).mockResolvedValueOnce({ ok: true, image: processedAvatar(4) })
    await expect(uploadAvatar(victim, file)).rejects.toThrow()

    expect(await filesOf(victim)).toEqual([])
    expect((await profileOf(victim))?.avatarUrl).toBeNull()
  })
})

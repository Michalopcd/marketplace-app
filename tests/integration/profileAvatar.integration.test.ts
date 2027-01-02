/**
 * Issue #56 – profile and avatar against the local test emulators (Auth 9099, Firestore 8080,
 * project demo-now-marketplace), with the real services and Security Rules. Only `firebase.ts`
 * and `firestore/db.ts` (this test's app instance) and `processAvatar` (no canvas in Node) are
 * replaced. Since Issue #84 the photo is a Firestore document, saved with the profile.
 *
 * Non-destructive: it never clears the emulators. Each test signs up its own accounts, and
 * `afterEach` removes only their data. It never touches the npm run dev:local emulators.
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut, type Auth } from 'firebase/auth'
import {
  Bytes,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const session = vi.hoisted(() => ({ uid: null as string | null }))
vi.mock('../../src/services/firebase', () => ({
  isFirestoreAvailable: () => true,
  currentUserId: () => session.uid,
}))
vi.mock('../../src/services/firestore/db', () => ({ getFirebaseDb: vi.fn() }))
vi.mock('../../src/services/imageService', () => ({ processAvatar: vi.fn() }))

import { removeAvatar, uploadAvatar } from '../../src/services/avatarService'
import { getFirebaseDb } from '../../src/services/firestore/db'
import { readPicture } from '../../src/services/firestore/pictures'
import { processAvatar } from '../../src/services/imageService'
import { getPublicUser, saveAvatar, updateProfile } from '../../src/services/usersService'
import { deleteTestUsersData, PROJECT_ID } from './emulatorAdmin'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'

let app: FirebaseApp
let auth: Auth
let db: Firestore
let testUids: string[] = []

async function newUser(): Promise<string> {
  const email = `avatar-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const { user } = await createUserWithEmailAndPassword(auth, email, PASSWORD)
  testUids.push(user.uid)
  session.uid = user.uid
  await setDoc(doc(db, 'users', user.uid), {
    name: 'Tester awatara',
    avatarUrl: null,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return user.uid
}

/** 400 × 300, lossy WebP and JPEG. */
const HEADERS = {
  'image/webp': [
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 0, 0, 0, 0,
    0, 0, 0, 0x9d, 0x01, 0x2a, 0x90, 0x01, 0x2c, 0x01,
  ],
  'image/jpeg': [0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90],
}
function photo(fill: number, type: keyof typeof HEADERS = 'image/webp', size = 4096): Blob {
  const bytes = new Uint8Array(size).fill(fill)
  bytes.set(HEADERS[type])
  return new Blob([bytes], { type })
}
const choose = (blob: Blob) => vi.mocked(processAvatar).mockResolvedValueOnce({ ok: true, blob })
const bytesOf = async (blob: Blob | null) => blob && [...new Uint8Array(await blob.arrayBuffer())]

/** What the server has, never the local cache. */
async function saved(uid: string) {
  const [profile, picture] = await Promise.all([
    getDocFromServer(doc(db, 'users', uid)),
    getDocFromServer(doc(db, 'users', uid, 'avatar', 'photo')),
  ])
  const data: unknown = picture.data()?.data
  return {
    avatarUrl: profile.data()?.avatarUrl as string | null,
    bytes: data instanceof Bytes ? [...data.toUint8Array()] : null,
  }
}

const file = new File(['x'], 'avatar.png', { type: 'image/png' })

beforeAll(() => {
  app = initializeApp({ apiKey: 'demo-api-key', projectId: PROJECT_ID }, `integration-avatar-${RUN_ID}`)
  auth = getAuth(app)
  db = getFirestore(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  vi.mocked(getFirebaseDb).mockReturnValue(db)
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

describe('profile avatar flow (Issues #56, #84)', () => {
  it('saves, replaces and removes the photo together with its address', async () => {
    const uid = await newUser()

    const first = photo(1, 'image/webp', 60_000)
    choose(first)
    const firstUrl = await uploadAvatar(uid, file)
    expect(await saved(uid)).toEqual({ avatarUrl: firstUrl, bytes: await bytesOf(first) })

    const second = photo(2, 'image/jpeg')
    choose(second)
    const secondUrl = await uploadAvatar(uid, file)
    expect(secondUrl).not.toBe(firstUrl)
    expect(await saved(uid)).toEqual({ avatarUrl: secondUrl, bytes: await bytesOf(second) })

    const shown = await readPicture(`users/${uid}/avatar/photo`)
    expect(shown?.type).toBe('image/jpeg')
    expect(await bytesOf(shown)).toEqual(await bytesOf(second))

    await removeAvatar(uid)
    expect(await saved(uid)).toEqual({ avatarUrl: null, bytes: null })
    expect(await readPicture(`users/${uid}/avatar/photo`)).toBeNull()
  })

  // The rules check only the signature, so the app must not trust the rest.
  it.each([
    ['text after a JPEG signature', [0xff, 0xd8, 0xff, ...new TextEncoder().encode('<script>alert(1)</script>')]],
    ['a picture of 16383 × 16383', [...HEADERS['image/webp'].slice(0, 26), 0xff, 0x3f, 0xff, 0x3f]],
  ])('a modified client can save %s, but the app does not show it', async (_, bytes) => {
    const uid = await newUser()
    const path = `users/${uid}/avatar/photo`
    await setDoc(doc(db, path), { data: Bytes.fromUint8Array(new Uint8Array(bytes)) })

    expect(await readPicture(path)).toBeNull()
  })

  it('shows the avatar and bio in the public profile without the e-mail', async () => {
    const uid = await newUser()
    await updateProfile(uid, { name: '  Ola Tester ', bio: 'Lubię rowery.', location: 'Kraków' })
    choose(photo(3))
    const url = await uploadAvatar(uid, file)

    const profile = await getPublicUser(uid)
    expect(profile).toMatchObject({ id: uid, name: 'Ola Tester', bio: 'Lubię rowery.', location: 'Kraków', avatarUrl: url })
    expect(JSON.stringify(profile)).not.toContain('@test.integration')

    await updateProfile(uid, { name: 'Ola Tester', bio: '', location: '' })
    const after = (await getDocFromServer(doc(db, 'users', uid))).data()
    expect(after).not.toHaveProperty('location')
    expect(after?.avatarUrl).toBe(url)
  })

  it.each([
    ['too large', photo(4, 'image/webp', 60_001)],
    ['not a picture', new Blob([new Uint8Array(500).fill(7)])],
  ])('a photo that is %s changes nothing: the previous one stays with its address', async (_, wrong) => {
    const uid = await newUser()
    choose(photo(1))
    await uploadAvatar(uid, file)
    const before = await saved(uid)

    choose(wrong)
    await expect(uploadAvatar(uid, file)).rejects.toMatchObject({ code: 'permission-denied' })
    expect(await saved(uid)).toEqual(before)
  })

  it("the rules refuse replacing and removing another user's photo, and nothing changes", async () => {
    const victim = await newUser()
    choose(photo(1))
    await uploadAvatar(victim, file)
    const before = await saved(victim)

    await newUser()
    // As a modified client would: the app's own check is told it is the victim.
    session.uid = victim
    await expect(saveAvatar(victim, photo(9))).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(saveAvatar(victim, null)).rejects.toMatchObject({ code: 'permission-denied' })
    expect(await saved(victim)).toEqual(before)
  })

  it.each(['signs out', 'changes the account'])('saves nothing when the user %s while the photo is compressed', async (what) => {
    const uid = await newUser()
    let other: string | null = null
    vi.mocked(processAvatar).mockImplementationOnce(async () => {
      if (what === 'changes the account') other = await newUser()
      else {
        await signOut(auth)
        session.uid = null
      }
      return { ok: true, blob: photo(5) }
    })

    await expect(uploadAvatar(uid, file)).rejects.toMatchObject({ code: 'session-changed' })
    expect(await saved(uid)).toEqual({ avatarUrl: null, bytes: null })
    if (other) expect(await saved(other)).toEqual({ avatarUrl: null, bytes: null })
  })

  // A server that does not answer; the real loss of a connection is in e2e/profile.spec.ts.
  it('without a connection saves nothing and reports it', async () => {
    const uid = await newUser()
    const offlineApp = initializeApp({ projectId: PROJECT_ID }, `offline-${RUN_ID}`)
    const offlineDb = getFirestore(offlineApp)
    connectFirestoreEmulator(offlineDb, '127.0.0.1', 9)
    vi.mocked(getFirebaseDb).mockReturnValue(offlineDb)
    try {
      choose(photo(6))
      await expect(uploadAvatar(uid, file)).rejects.toMatchObject({ code: 'unavailable' })
      await expect(readPicture(`users/${uid}/avatar/photo`)).rejects.toMatchObject({ code: 'unavailable' })
    } finally {
      vi.mocked(getFirebaseDb).mockReturnValue(db)
      await deleteApp(offlineApp)
    }

    expect(await saved(uid)).toEqual({ avatarUrl: null, bytes: null })
    choose(photo(6))
    await uploadAvatar(uid, file)
    expect((await saved(uid)).bytes).not.toBeNull()
  })
})

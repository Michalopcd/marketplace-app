/**
 * Issue #58 – favorites against the local test emulators (Auth 9099, Firestore
 * 8080, project demo-now-marketplace) with the real favoritesService and the
 * real Security Rules. Only `firebase.ts` is replaced (this test's app instance).
 *
 * Proves what the unit tests cannot: `serverTimestamp()` passes the
 * `createdAt == request.time` rule, the listener sees the change, the list is
 * newest first, and another account is refused.
 *
 * Non-destructive: it never clears the emulators. Each test signs up its own
 * accounts, and `afterEach` removes only their favorites, profiles and accounts.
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
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/firebase', () => ({
  isFirestoreAvailable: () => true,
  currentUserId: () => null,
}))
vi.mock('../../src/services/firestore/db', () => ({ getFirebaseDb: vi.fn() }))

import { getFirebaseDb } from '../../src/services/firestore/db'
import {
  addFavorite,
  findFavorites,
  getFavorites,
  getOlderFavorites,
  removeFavorite,
  subscribeToFavorites,
  type FavoritesSnapshot,
} from '../../src/services/favoritesService'
import { FAVORITES_WINDOW } from '../../src/utils/constants'
import { deleteTestUsersData, favoriteIdsOf, PROJECT_ID } from './emulatorAdmin'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'

let app: FirebaseApp
let auth: Auth
let db: Firestore
let testUids: string[] = []

async function newUser(): Promise<{ uid: string; email: string }> {
  const email = `favorites-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const { user } = await createUserWithEmailAndPassword(auth, email, PASSWORD)
  testUids.push(user.uid)
  return { uid: user.uid, email }
}

/**
 * Waits for the first server-confirmed snapshot that matches. The listener is
 * always stopped: on a match, on an error and after `timeoutMs` (no leak).
 */
function nextServerSnapshot(
  uid: string,
  matches: (ids: string[]) => boolean,
  timeoutMs = 10_000,
): Promise<FavoritesSnapshot> {
  return new Promise((resolve, reject) => {
    let stop: () => void = () => {}
    const timer = setTimeout(() => {
      stop()
      reject(new Error(`No matching favorites snapshot within ${timeoutMs} ms`))
    }, timeoutMs)
    const settle = () => {
      clearTimeout(timer)
      stop()
    }
    stop = subscribeToFavorites(
      uid,
      (snapshot) => {
        if (!snapshot.fromCache && matches(snapshot.ids)) {
          settle()
          resolve(snapshot)
        }
      },
      (error) => {
        settle()
        reject(error)
      },
    )
  })
}

beforeAll(() => {
  app = initializeApp({ apiKey: 'demo-api-key', projectId: PROJECT_ID }, `integration-favorites-${RUN_ID}`)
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

describe('favorites flow (Issue #58)', () => {
  it('adds with the server time, lists newest first, is live, and removes', async () => {
    const { uid } = await newUser()

    const seen = nextServerSnapshot(uid, (ids) => ids.length === 2)
    await addFavorite(uid, 'listing-old')
    await addFavorite(uid, 'listing-new')
    expect((await seen).ids).toEqual(['listing-new', 'listing-old'])
    expect(await getFavorites(uid)).toEqual(['listing-new', 'listing-old'])

    // Adding again (e.g. from another device) is a success and changes nothing.
    await expect(addFavorite(uid, 'listing-old')).resolves.toBeUndefined()
    expect(await favoriteIdsOf(uid)).toHaveLength(2)

    const afterRemove = nextServerSnapshot(uid, (ids) => ids.length === 1)
    await removeFavorite(uid, 'listing-new')
    expect((await afterRemove).ids).toEqual(['listing-old'])
    expect(await favoriteIdsOf(uid)).toEqual(['listing-old'])
  })

  it('pages through more favorites than the live window, also with equal times, and finds single ones (Issue #84)', async () => {
    const { uid } = await newUser()
    await addFavorite(uid, 'oldest')
    // One write, so one server time for all: the order then comes from the id.
    const batch = writeBatch(db)
    for (let i = 0; i < FAVORITES_WINDOW + 24; i += 1) {
      batch.set(doc(db, 'users', uid, 'favorites', `f${String(i).padStart(3, '0')}`), { createdAt: serverTimestamp() })
    }
    await batch.commit()

    const live = await nextServerSnapshot(uid, (ids) => ids.length === FAVORITES_WINDOW)
    const second = await getOlderFavorites(uid, live.cursor!)
    const third = await getOlderFavorites(uid, second.cursor!)
    expect([second.ids.length, third.ids.length]).toEqual([20, 5])
    expect(third).toEqual({ ids: [expect.anything(), expect.anything(), expect.anything(), expect.anything(), 'oldest'] })
    expect(new Set([...live.ids, ...second.ids, ...third.ids]).size).toBe(FAVORITES_WINDOW + 25)

    expect((await findFavorites(uid, ['oldest', 'f000', 'never'])).toSorted()).toEqual(['f000', 'oldest'])
    // Adding an old favorite again changes nothing, so a click before the check is safe.
    await addFavorite(uid, 'oldest')
    expect((await getOlderFavorites(uid, second.cursor!)).ids.at(-1)).toBe('oldest')
    await removeFavorite(uid, 'oldest')
    expect(await findFavorites(uid, ['oldest'])).toEqual([])

    await signOut(auth)
    await expect(getOlderFavorites(uid, live.cursor!)).rejects.toThrow('Brak uprawnień do tej operacji.')
    await expect(findFavorites(uid, ['f000'])).rejects.toThrow('Brak uprawnień do tej operacji.')
  }, 30_000)

  it("refuses to read or change another user's favorites", async () => {
    const alice = await newUser()
    await addFavorite(alice.uid, 'listing-1')
    await signOut(auth)

    await newUser() // Bob is signed in now.
    await expect(getFavorites(alice.uid)).rejects.toThrow('Brak uprawnień do tej operacji.')
    await expect(addFavorite(alice.uid, 'listing-2')).rejects.toThrow('Brak uprawnień do tej operacji.')
    await expect(removeFavorite(alice.uid, 'listing-1')).rejects.toThrow('Brak uprawnień do tej operacji.')

    await signOut(auth)
    await signInWithEmailAndPassword(auth, alice.email, PASSWORD)
    expect(await getFavorites(alice.uid)).toEqual(['listing-1'])
  })

  it('clean-up removes every favorite of a test account, past one page of 300', async () => {
    const { uid } = await newUser()
    await Promise.all(Array.from({ length: 305 }, (_, index) => addFavorite(uid, `listing-${index}`)))
    expect(await favoriteIdsOf(uid)).toHaveLength(305)

    await deleteTestUsersData([uid])
    testUids = testUids.filter((id) => id !== uid)
    expect(await favoriteIdsOf(uid)).toEqual([])
  }, 60_000)
})

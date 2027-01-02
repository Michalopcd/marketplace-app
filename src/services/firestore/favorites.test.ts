import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FAVORITES_WINDOW, MAX_FAVORITES } from '../../utils/constants'

interface FakeRef {
  path: string
  id: string
}
interface FakeSnapshot {
  docs: { id: string; get: (field: string) => unknown }[]
  metadata: { fromCache: boolean }
}

const collection = vi.fn((_db: unknown, ...segments: string[]): FakeRef => ({
  path: segments.join('/'),
  id: segments[segments.length - 1],
}))
const doc = vi.fn((parent: FakeRef, id: string): FakeRef => ({ path: `${parent.path}/${id}`, id }))
const limit = vi.fn((count: number) => ({ count }))
const orderBy = vi.fn((field: string, direction: string) => ({ field, direction }))
const startAfter = vi.fn((...values: unknown[]) => ({ values }))
const where = vi.fn((field: unknown, operator: string, value: unknown) => ({ field, operator, value }))
const query = vi.fn((ref: FakeRef, order: unknown) => ({ ref, order }))
const serverTimestamp = vi.fn(() => 'SERVER_TIME')
const setDoc = vi.fn<(ref: FakeRef, data: unknown) => Promise<void>>()
const deleteDoc = vi.fn<(ref: FakeRef) => Promise<void>>()
const getDoc = vi.fn<(ref: FakeRef) => Promise<{ exists: () => boolean }>>()
const getDocs = vi.fn<(q: unknown) => Promise<FakeSnapshot>>()
const getDocsFromServer = vi.fn<(q: unknown) => Promise<FakeSnapshot>>()
class Timestamp {
  seconds: number
  nanoseconds: number
  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds
    this.nanoseconds = nanoseconds
  }
}
type Next = (snapshot: FakeSnapshot) => void
type Fail = (error: unknown) => void
const onSnapshot = vi.fn<(q: unknown, options: unknown, next: Next, fail: Fail) => () => void>()

vi.mock('firebase/firestore', () => ({
  collection,
  doc,
  orderBy,
  limit,
  query,
  serverTimestamp,
  setDoc,
  deleteDoc,
  getDoc,
  getDocs,
  getDocsFromServer,
  documentId: () => 'ID',
  startAfter,
  where,
  Timestamp,
  onSnapshot,
}))

const getFirebaseDb = vi.fn(() => ({ name: 'db' }))
vi.mock('./db', () => ({ getFirebaseDb: () => getFirebaseDb() }))

const { addFavorite, removeFavorite, getFavorites, getOlderFavorites, findFavorites, subscribeToFavorites } =
  await import('./favorites')

const firebaseError = (code: string) => Object.assign(new Error(`Firebase: raw ${code}`), { code })
const snapshot = (ids: string[], fromCache = false): FakeSnapshot => ({
  docs: ids.map((id, i) => ({ id, get: () => new Timestamp(1000 - i, 5) })),
  metadata: { fromCache },
})

beforeEach(() => {
  vi.clearAllMocks()
  setDoc.mockResolvedValue()
  deleteDoc.mockResolvedValue()
})

describe('favoritesService (Issue #58)', () => {
  describe('addFavorite', () => {
    it('saves users/{uid}/favorites/{listingId} with only the server time', async () => {
      await addFavorite('alice', 'listing-1')

      expect(setDoc).toHaveBeenCalledWith({ path: 'users/alice/favorites/listing-1', id: 'listing-1' }, {
        createdAt: 'SERVER_TIME',
      })
    })

    it('succeeds when the favorite already exists (added on another device)', async () => {
      // The rules allow no update, so a second `setDoc` is refused.
      setDoc.mockRejectedValue(firebaseError('permission-denied'))
      getDoc.mockResolvedValue({ exists: () => true })

      await expect(addFavorite('alice', 'listing-1')).resolves.toBeUndefined()
    })

    it('reports a refusal in Polish, without the raw Firebase text', async () => {
      setDoc.mockRejectedValue(firebaseError('permission-denied'))
      getDoc.mockResolvedValue({ exists: () => false })

      const error = await addFavorite('alice', 'listing-1').catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toBe('Brak uprawnień do tej operacji.')
    })

    it('keeps the Polish refusal when checking for an existing favorite is refused too', async () => {
      setDoc.mockRejectedValue(firebaseError('permission-denied'))
      getDoc.mockRejectedValue(firebaseError('permission-denied'))

      await expect(addFavorite('alice', 'listing-1')).rejects.toThrow('Brak uprawnień do tej operacji.')
    })

    it('reports a missing Firestore in Polish, without the raw setup error', async () => {
      getFirebaseDb.mockImplementationOnce(() => {
        throw new Error('Missing Firebase configuration: VITE_FIREBASE_API_KEY')
      })
      await expect(addFavorite('alice', 'listing-1')).rejects.toThrow('Coś poszło nie tak')

      getFirebaseDb.mockImplementationOnce(() => {
        throw new Error('Missing Firebase configuration')
      })
      await expect(removeFavorite('alice', 'listing-1')).rejects.toThrow('Coś poszło nie tak')

      getFirebaseDb.mockImplementationOnce(() => {
        throw new Error('Missing Firebase configuration')
      })
      await expect(getFavorites('alice')).rejects.toThrow('Coś poszło nie tak')
    })

    it('reports a network error in Polish', async () => {
      setDoc.mockRejectedValue(firebaseError('unavailable'))
      await expect(addFavorite('alice', 'listing-1')).rejects.toThrow('Usługa jest chwilowo niedostępna')
      expect(getDoc).not.toHaveBeenCalled()
    })

    it('rejects an empty user or listing id without calling Firestore', async () => {
      await expect(addFavorite('', 'listing-1')).rejects.toThrow()
      await expect(addFavorite('alice', '')).rejects.toThrow()
      expect(setDoc).not.toHaveBeenCalled()
    })
  })

  describe('removeFavorite', () => {
    it('deletes the favorite document', async () => {
      await removeFavorite('alice', 'listing-1')
      expect(deleteDoc).toHaveBeenCalledWith({ path: 'users/alice/favorites/listing-1', id: 'listing-1' })
    })

    it('reports errors in Polish', async () => {
      deleteDoc.mockRejectedValue(firebaseError('deadline-exceeded'))
      await expect(removeFavorite('alice', 'listing-1')).rejects.toThrow('Upłynął czas oczekiwania')
    })
  })

  describe('getFavorites', () => {
    it('returns the listing ids, newest first (D5)', async () => {
      getDocs.mockResolvedValue(snapshot(['b', 'a']))

      expect(await getFavorites('alice')).toEqual(['b', 'a'])
      expect(collection).toHaveBeenCalledWith({ name: 'db' }, 'users', 'alice', 'favorites')
      expect(orderBy).toHaveBeenCalledWith('createdAt', 'desc')
      expect(limit).toHaveBeenCalledWith(MAX_FAVORITES)
    })

    it('reports errors in Polish', async () => {
      getDocs.mockRejectedValue(firebaseError('permission-denied'))
      await expect(getFavorites('alice')).rejects.toThrow('Brak uprawnień do tej operacji.')
    })
  })

  describe('getOlderFavorites (Issue #84)', () => {
    const cursor = { id: 'f99', createdAt: { seconds: 901, nanoseconds: 5 } }

    it('reads the next 20 ids after the cursor, from the server', async () => {
      const page = Array.from({ length: 21 }, (_, i) => `o${i}`)
      getDocsFromServer.mockResolvedValue(snapshot(page))

      expect(await getOlderFavorites('alice', cursor)).toEqual({
        ids: page.slice(0, 20),
        cursor: { id: 'o19', createdAt: { seconds: 981, nanoseconds: 5 } },
      })
      expect(startAfter).toHaveBeenCalledWith(new Timestamp(901, 5), 'f99')
      expect(limit).toHaveBeenCalledWith(21)
    })

    it('has no cursor at the end and reports errors in Polish', async () => {
      getDocsFromServer.mockResolvedValue(snapshot(['o1']))
      expect((await getOlderFavorites('alice', cursor)).cursor).toBeUndefined()
      getDocsFromServer.mockRejectedValue(firebaseError('unavailable'))
      await expect(getOlderFavorites('alice', cursor)).rejects.toThrow('Usługa jest chwilowo niedostępna')
    })
  })

  describe('findFavorites (Issue #84)', () => {
    it('asks about the given listings only, 30 at a time', async () => {
      const ids = Array.from({ length: 35 }, (_, i) => `l${i}`)
      getDocsFromServer.mockResolvedValueOnce(snapshot(['l3'])).mockResolvedValueOnce(snapshot(['l31']))

      expect(await findFavorites('alice', ids)).toEqual(['l3', 'l31'])
      expect(where).toHaveBeenNthCalledWith(1, 'ID', 'in', ids.slice(0, 30))
      expect(where).toHaveBeenNthCalledWith(2, 'ID', 'in', ids.slice(30))
      expect(limit).toHaveBeenNthCalledWith(1, 30)
      expect(limit).toHaveBeenNthCalledWith(2, 5)
    })

    it('reports errors in Polish', async () => {
      getDocsFromServer.mockRejectedValue(firebaseError('permission-denied'))
      await expect(findFavorites('alice', ['l1'])).rejects.toThrow('Brak uprawnień do tej operacji.')
    })
  })

  describe('subscribeToFavorites', () => {
    it('delivers the ids newest first with the cache flag, and returns the unsubscribe', () => {
      const unsubscribe = vi.fn()
      onSnapshot.mockReturnValue(unsubscribe)
      const next = vi.fn()

      const stop = subscribeToFavorites('alice', next, vi.fn())
      const [, options, deliver] = onSnapshot.mock.calls[0]
      deliver(snapshot(['b', 'a'], true))

      expect(options).toEqual({ includeMetadataChanges: true })
      expect(orderBy).toHaveBeenCalledWith('createdAt', 'desc')
      expect(limit).toHaveBeenCalledWith(MAX_FAVORITES)
      expect(next).toHaveBeenCalledWith({ ids: ['b', 'a'], fromCache: true })
      const full = Array.from({ length: FAVORITES_WINDOW }, (_, i) => `f${i}`)
      deliver(snapshot(full))
      expect(next).toHaveBeenLastCalledWith({ ids: full, fromCache: false })
      // One more than the window only tells that there are older ones.
      deliver(snapshot([...full, 'older']))
      expect(next).toHaveBeenLastCalledWith({
        ids: full,
        cursor: { id: 'f99', createdAt: { seconds: 901, nanoseconds: 5 } },
        fromCache: false,
      })
      stop()
      expect(unsubscribe).toHaveBeenCalled()
    })

    it('reports listener errors in Polish', () => {
      onSnapshot.mockReturnValue(vi.fn())
      const fail = vi.fn()
      subscribeToFavorites('alice', vi.fn(), fail)
      const [, , , onError] = onSnapshot.mock.calls[0]

      onError(firebaseError('permission-denied'))
      expect(fail).toHaveBeenCalledWith(expect.objectContaining({ message: 'Brak uprawnień do tej operacji.' }))
    })

    it('reports a missing Firestore asynchronously, and not after unsubscribing', async () => {
      getFirebaseDb.mockImplementationOnce(() => {
        throw new Error('no emulator')
      }).mockImplementationOnce(() => {
        throw new Error('no emulator')
      })
      const fail = vi.fn()
      subscribeToFavorites('alice', vi.fn(), fail)
      expect(fail).not.toHaveBeenCalled()
      await Promise.resolve()
      expect(fail).toHaveBeenCalledTimes(1)

      const silent = vi.fn()
      const stop = subscribeToFavorites('alice', vi.fn(), silent)
      stop()
      await Promise.resolve()
      expect(silent).not.toHaveBeenCalled()
    })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authStateChanged, logoutUser } from './authSlice'
import { setupStore } from '../store'
import {
  favoritesReducer,
  initialFavoritesState,
  selectFavoriteIds,
  favoritesReceived,
  favoritesSubscriptionFailed,
  favoritesSubscriptionStarted,
  favoritesSyncRetried,
  selectFavoriteFailedId,
  selectFavoritesStatus,
  selectIsFavoritePending,
  selectIsFavorite,
  toggleFavorite,
  toggleFavoriteRemote,
} from './favoritesSlice'

const addFavorite = vi.fn<(uid: string, id: string) => Promise<void>>()
const removeFavorite = vi.fn<(uid: string, id: string) => Promise<void>>()
vi.mock('../../services/favoritesService', () => ({
  addFavorite: (uid: string, id: string) => addFavorite(uid, id),
  removeFavorite: (uid: string, id: string) => removeFavorite(uid, id),
}))
vi.mock('../../services/authService', () => ({ login: vi.fn(), logout: vi.fn(), register: vi.fn() }))

const alice = { uid: 'alice', email: 'alice@example.com', displayName: 'Alice' }
const bob = { uid: 'bob', email: 'bob@example.com', displayName: 'Bob' }

/** A promise the test settles by hand, to hold a write "in flight". */
function deferred() {
  let resolve: () => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** A store with Alice signed in and her favorites listener delivering `ids`. */
function aliceStore(ids: string[] = []) {
  const store = setupStore({ auth: { status: 'authenticated', user: alice, error: null, profileStatus: 'ready' } })
  store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
  store.dispatch(favoritesReceived({ subscriptionId: 's1', ids, fromCache: false }))
  return store
}

beforeEach(() => {
  vi.clearAllMocks()
  addFavorite.mockResolvedValue()
  removeFavorite.mockResolvedValue()
})

describe('favoritesReducer', () => {
  it('starts empty', () => {
    expect(favoritesReducer(undefined, { type: 'unknown' })).toEqual(initialFavoritesState)
    expect(initialFavoritesState.ids).toEqual([])
  })

  it('adds a listing that is not a favorite yet', () => {
    const next = favoritesReducer(initialFavoritesState, toggleFavorite('listing-1'))

    expect(next.ids).toEqual(['listing-1'])
  })

  it('removes a listing that already is a favorite', () => {
    const state = { ...initialFavoritesState, ids: ['listing-1', 'listing-2'] }

    expect(favoritesReducer(state, toggleFavorite('listing-1')).ids).toEqual(['listing-2'])
  })

  it('does not mutate the previous state', () => {
    const state = Object.freeze({ ...initialFavoritesState, ids: Object.freeze(['listing-1']) as string[] })

    expect(() => favoritesReducer(state, toggleFavorite('listing-2'))).not.toThrow()
    expect(state.ids).toEqual(['listing-1'])
  })
})

describe('favorites selectors (wired into the store)', () => {
  it('reports whether a listing is a favorite', () => {
    const store = setupStore()

    expect(selectIsFavorite(store.getState(), 'listing-1')).toBe(false)

    store.dispatch(toggleFavorite('listing-1'))

    expect(selectIsFavorite(store.getState(), 'listing-1')).toBe(true)
    expect(selectFavoriteIds(store.getState())).toEqual(['listing-1'])
  })
})

describe('Firestore sync (Issue #58)', () => {
  describe('listener', () => {
    it('loads the ids of the signed-in user, newest first', () => {
      const store = setupStore()
      store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
      expect(selectFavoritesStatus(store.getState())).toBe('loading')

      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['b', 'a'], fromCache: false }))
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])
      expect(selectFavoritesStatus(store.getState())).toBe('ready')
    })

    it('ignores what an old subscription still delivers', () => {
      const store = aliceStore(['a'])
      store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's2' }))
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['old'], fromCache: false }))
      store.dispatch(favoritesSubscriptionFailed({ subscriptionId: 's1', error: 'x' }))
      expect(selectFavoriteIds(store.getState())).toEqual(['a'])
      expect(selectFavoritesStatus(store.getState())).toBe('loading')
    })

    it('starting for another user drops the previous user\'s favorites at once', () => {
      const store = aliceStore(['a'])
      store.dispatch(favoritesSubscriptionStarted({ uid: 'bob', subscriptionId: 's2' }))
      expect(selectFavoriteIds(store.getState())).toEqual([])
    })

    it('reports a listener error; a retry asks for a new subscription', () => {
      const store = aliceStore(['a'])
      store.dispatch(favoritesSubscriptionFailed({ subscriptionId: 's1', error: 'Brak uprawnień.' }))
      expect(selectFavoritesStatus(store.getState())).toBe('error')

      const before = store.getState().favorites.retryCount
      store.dispatch(favoritesSyncRetried())
      expect(store.getState().favorites.retryCount).toBe(before + 1)
    })
  })

  describe('sign-out and account change', () => {
    it('clears the favorites at once on sign-out, even with a write in flight', async () => {
      const store = aliceStore(['a'])
      const write = deferred()
      addFavorite.mockReturnValue(write.promise)
      const pending = store.dispatch(toggleFavoriteRemote('b'))

      store.dispatch(authStateChanged(null))
      expect(store.getState().favorites).toEqual(initialFavoritesState)

      write.resolve()
      await pending
      expect(store.getState().favorites).toEqual(initialFavoritesState)
    })

    it('clears the favorites when logout succeeds', () => {
      const store = aliceStore(['a'])
      store.dispatch({ type: logoutUser.fulfilled.type })
      expect(selectFavoriteIds(store.getState())).toEqual([])
    })

    it("a late end of A's write never changes B's favorites (success or failure)", async () => {
      const store = aliceStore(['a'])
      const add = deferred()
      const remove = deferred()
      addFavorite.mockReturnValue(add.promise)
      removeFavorite.mockReturnValue(remove.promise)
      const adding = store.dispatch(toggleFavoriteRemote('b'))
      const removing = store.dispatch(toggleFavoriteRemote('a'))

      store.dispatch(authStateChanged(bob))
      store.dispatch(favoritesSubscriptionStarted({ uid: 'bob', subscriptionId: 's2' }))
      store.dispatch(favoritesReceived({ subscriptionId: 's2', ids: ['x'], fromCache: false }))
      add.resolve()
      remove.reject(new Error('Usługa jest chwilowo niedostępna.'))
      await Promise.all([adding, removing])

      expect(selectFavoriteIds(store.getState())).toEqual(['x'])
      expect(selectFavoriteFailedId(store.getState())).toBeNull()
    })
  })

  describe('toggleFavoriteRemote (D1)', () => {
    it('adds optimistically, saves for the signed-in user and keeps it after success', async () => {
      const store = aliceStore(['a'])
      const write = deferred()
      addFavorite.mockReturnValue(write.promise)

      const pending = store.dispatch(toggleFavoriteRemote('b'))
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])
      expect(selectIsFavoritePending(store.getState(), 'b')).toBe(true)
      expect(addFavorite).toHaveBeenCalledWith('alice', 'b')

      write.resolve()
      await pending
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])
      expect(selectIsFavoritePending(store.getState(), 'b')).toBe(false)
    })

    it('removes optimistically and saves the removal', async () => {
      const store = aliceStore(['b', 'a'])
      await store.dispatch(toggleFavoriteRemote('a'))
      expect(removeFavorite).toHaveBeenCalledWith('alice', 'a')
      expect(selectFavoriteIds(store.getState())).toEqual(['b'])
    })

    it('rolls back to the Firestore state and marks the listing on failure', async () => {
      const store = aliceStore(['a'])
      addFavorite.mockRejectedValue(new Error('Usługa jest chwilowo niedostępna.'))

      await store.dispatch(toggleFavoriteRemote('b'))
      expect(selectFavoriteIds(store.getState())).toEqual(['a'])
      expect(selectFavoriteFailedId(store.getState())).toBe('b')
      expect(selectIsFavoritePending(store.getState(), 'b')).toBe(false)
    })

    it('a new attempt clears the failure (retry)', async () => {
      const store = aliceStore([])
      addFavorite.mockRejectedValueOnce(new Error('x'))
      await store.dispatch(toggleFavoriteRemote('b'))

      await store.dispatch(toggleFavoriteRemote('b'))
      expect(selectFavoriteFailedId(store.getState())).toBeNull()
      expect(selectFavoriteIds(store.getState())).toEqual(['b'])
    })

    it('ignores more clicks on the same listing while it saves (no opposite writes)', async () => {
      const store = aliceStore([])
      const write = deferred()
      addFavorite.mockReturnValue(write.promise)

      const first = store.dispatch(toggleFavoriteRemote('b'))
      await store.dispatch(toggleFavoriteRemote('b'))
      await store.dispatch(toggleFavoriteRemote('b'))
      expect(addFavorite).toHaveBeenCalledTimes(1)
      expect(removeFavorite).not.toHaveBeenCalled()

      write.resolve()
      await first
      expect(selectFavoriteIds(store.getState())).toEqual(['b'])
    })

    it('a snapshot from before the write does not undo the optimistic change', async () => {
      const store = aliceStore(['a'])
      const write = deferred()
      addFavorite.mockReturnValue(write.promise)
      const pending = store.dispatch(toggleFavoriteRemote('b'))

      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['a'], fromCache: true }))
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])

      write.resolve()
      await pending
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['b', 'a'], fromCache: false }))
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])
    })

    it('ends up equal to Firestore after the write (a later snapshot wins)', async () => {
      const store = aliceStore(['a'])
      await store.dispatch(toggleFavoriteRemote('b'))
      // Removed meanwhile on another device:
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['a'], fromCache: false }))
      expect(selectFavoriteIds(store.getState())).toEqual(['a'])
    })

    it('saves nothing until the saved favorites are known (loading or a failed listener)', async () => {
      const store = setupStore({ auth: { status: 'authenticated', user: alice, error: null, profileStatus: 'ready' } })
      store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
      // Still loading: 'b' may already be a favorite, so "add" could be the wrong action.
      await store.dispatch(toggleFavoriteRemote('b'))
      expect(addFavorite).not.toHaveBeenCalled()
      expect(selectFavoriteIds(store.getState())).toEqual([])

      store.dispatch(favoritesSubscriptionFailed({ subscriptionId: 's1', error: 'x' }))
      await store.dispatch(toggleFavoriteRemote('b'))
      expect(addFavorite).not.toHaveBeenCalled()
      expect(removeFavorite).not.toHaveBeenCalled()
    })

    it('saves once a snapshot arrived, also one read from the cache', async () => {
      const store = setupStore({ auth: { status: 'authenticated', user: alice, error: null, profileStatus: 'ready' } })
      store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['b'], fromCache: true }))

      await store.dispatch(toggleFavoriteRemote('b'))
      expect(removeFavorite).toHaveBeenCalledWith('alice', 'b')
      expect(addFavorite).not.toHaveBeenCalled()
    })

    it('treats a snapshot that arrives after a successful save as the Firestore truth', async () => {
      // The SDK delivers snapshots in order and includes acknowledged writes, so a
      // snapshot without 'b' after the save means 'b' was really removed (another device).
      const store = aliceStore(['a'])
      await store.dispatch(toggleFavoriteRemote('b'))
      expect(selectIsFavorite(store.getState(), 'b')).toBe(true)

      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['b', 'a'], fromCache: false }))
      expect(selectIsFavorite(store.getState(), 'b')).toBe(true)
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['a'], fromCache: false }))
      expect(selectIsFavorite(store.getState(), 'b')).toBe(false)
    })

    it('two listings saved at once: one succeeds, the other rolls back alone', async () => {
      const store = aliceStore(['a'])
      const first = deferred()
      const second = deferred()
      addFavorite.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)

      const savingB = store.dispatch(toggleFavoriteRemote('b'))
      const savingC = store.dispatch(toggleFavoriteRemote('c'))
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'c', 'a'])

      // A cache snapshot with only the first write in between.
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['b', 'a'], fromCache: true }))
      second.reject(new Error('Usługa jest chwilowo niedostępna.'))
      await savingC
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])
      expect(selectFavoriteFailedId(store.getState())).toBe('c')
      expect(selectIsFavoritePending(store.getState(), 'b')).toBe(true)

      first.resolve()
      await savingB
      expect(selectFavoriteIds(store.getState())).toEqual(['b', 'a'])
      expect(selectIsFavoritePending(store.getState(), 'b')).toBe(false)
      expect(selectFavoriteFailedId(store.getState())).toBe('c')
    })

    it('signing out and back in to the same account loads its favorites again', async () => {
      const store = aliceStore(['a'])
      store.dispatch(authStateChanged(null))
      expect(selectFavoriteIds(store.getState())).toEqual([])

      store.dispatch(authStateChanged(alice))
      store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's2' }))
      await store.dispatch(toggleFavoriteRemote('a'))
      expect(removeFavorite).not.toHaveBeenCalled()

      store.dispatch(favoritesReceived({ subscriptionId: 's2', ids: ['a'], fromCache: false }))
      await store.dispatch(toggleFavoriteRemote('a'))
      expect(removeFavorite).toHaveBeenCalledWith('alice', 'a')
    })

    it('does nothing for a guest or before the favorites of this user are loaded', async () => {
      const guest = setupStore()
      await guest.dispatch(toggleFavoriteRemote('b'))

      const notLoaded = setupStore({ auth: { status: 'authenticated', user: alice, error: null, profileStatus: 'ready' } })
      await notLoaded.dispatch(toggleFavoriteRemote('b'))

      expect(addFavorite).not.toHaveBeenCalled()
      expect(selectFavoriteIds(guest.getState())).toEqual([])
      expect(selectFavoriteIds(notLoaded.getState())).toEqual([])
    })
  })
})

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authStateChanged } from '../redux/slices/authSlice'
import { favoriteCheckWanted, favoritesSyncRetried, initialFavoritesState } from '../redux/slices/favoritesSlice'
import { setupStore, type AppStore } from '../redux/store'
import {
  findFavorites,
  subscribeToFavorites,
  type FavoritesErrorHandler,
  type FavoritesSnapshotHandler,
} from '../services/favoritesService'
import { useFavoritesSync } from './useFavoritesSync'

vi.mock('../services/favoritesService', () => ({
  subscribeToFavorites: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  findFavorites: vi.fn(async () => []),
}))
vi.mock('../services/authService', () => ({ login: vi.fn(), logout: vi.fn(), register: vi.fn() }))

interface FakeListener {
  uid: string
  next: FavoritesSnapshotHandler
  error: FavoritesErrorHandler
  unsubscribe: ReturnType<typeof vi.fn>
}

const subscribe = vi.mocked(subscribeToFavorites)
let listeners: FakeListener[] = []

const alice = { uid: 'alice', email: 'alice@example.com', displayName: 'Alice' }
const bob = { uid: 'bob', email: 'bob@example.com', displayName: 'Bob' }

beforeEach(() => {
  listeners = []
  subscribe.mockReset()
  subscribe.mockImplementation((uid, next, error) => {
    const unsubscribe = vi.fn()
    listeners.push({ uid, next, error, unsubscribe })
    return unsubscribe
  })
})

const signedInStore = () =>
  setupStore({ auth: { status: 'authenticated', user: alice, error: null, profileStatus: 'ready' } })

function renderSync(store: AppStore, strict = false) {
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>
  return renderHook(() => useFavoritesSync(), { wrapper, reactStrictMode: strict })
}

const ids = (store: AppStore) => store.getState().favorites.ids

describe('useFavoritesSync (Issue #58)', () => {
  it('opens no listener for a guest', () => {
    renderSync(setupStore())
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('listens to the favorites of the signed-in user', () => {
    const store = signedInStore()
    renderSync(store)

    expect(listeners).toHaveLength(1)
    expect(listeners[0].uid).toBe('alice')
    act(() => listeners[0].next({ ids: ['b', 'a'], fromCache: false }))
    expect(ids(store)).toEqual(['b', 'a'])
    expect(store.getState().favorites.status).toBe('ready')
  })

  it('stops listening and clears the favorites on sign-out', () => {
    const store = signedInStore()
    renderSync(store)
    act(() => listeners[0].next({ ids: ['a'], fromCache: false }))

    act(() => {
      store.dispatch(authStateChanged(null))
    })
    expect(listeners[0].unsubscribe).toHaveBeenCalled()
    expect(store.getState().favorites).toEqual(initialFavoritesState)
  })

  it("switches to B's favorites; A's late snapshot or error changes nothing", () => {
    const store = signedInStore()
    renderSync(store)
    const aliceListener = listeners[0]

    act(() => {
      store.dispatch(authStateChanged(bob))
    })
    expect(aliceListener.unsubscribe).toHaveBeenCalled()
    expect(listeners[1].uid).toBe('bob')

    act(() => listeners[1].next({ ids: ['x'], fromCache: false }))
    act(() => aliceListener.next({ ids: ['a'], fromCache: false }))
    act(() => aliceListener.error(new Error('late')))
    expect(ids(store)).toEqual(['x'])
    expect(store.getState().favorites.status).toBe('ready')
  })

  it('keeps one active listener under StrictMode and unsubscribes on unmount', () => {
    const store = signedInStore()
    const { unmount } = renderSync(store, true)

    const active = listeners.filter((listener) => listener.unsubscribe.mock.calls.length === 0)
    expect(active).toHaveLength(1)
    act(() => active[0].next({ ids: ['a'], fromCache: false }))
    expect(ids(store)).toEqual(['a'])

    unmount()
    expect(listeners.every((listener) => listener.unsubscribe.mock.calls.length > 0)).toBe(true)
  })

  it('reports a listener error and subscribes again on retry', () => {
    const store = signedInStore()
    renderSync(store)

    act(() => listeners[0].error(new Error('Usługa jest chwilowo niedostępna. Spróbuj ponownie.')))
    expect(store.getState().favorites.status).toBe('error')

    act(() => {
      store.dispatch(favoritesSyncRetried())
    })
    expect(listeners[0].unsubscribe).toHaveBeenCalled()
    expect(listeners).toHaveLength(2)
    act(() => listeners[1].next({ ids: ['a'], fromCache: false }))
    expect(store.getState().favorites.status).toBe('ready')
  })

  it('ignores a snapshot or error the listener still delivers after unmount', () => {
    const store = signedInStore()
    const { unmount } = renderSync(store)
    act(() => listeners[0].next({ ids: ['a'], fromCache: false }))
    unmount()

    act(() => listeners[0].next({ ids: ['late'], fromCache: false }))
    act(() => listeners[0].error(new Error('late')))
    expect(ids(store)).toEqual(['a'])
    expect(store.getState().favorites.status).toBe('ready')
  })

  it('signing out and back in to the same account listens again from scratch', () => {
    const store = signedInStore()
    renderSync(store)
    act(() => listeners[0].next({ ids: ['a'], fromCache: false }))

    act(() => {
      store.dispatch(authStateChanged(null))
    })
    act(() => {
      store.dispatch(authStateChanged(alice))
    })
    expect(listeners).toHaveLength(2)
    expect(listeners[1].uid).toBe('alice')
    expect(store.getState().favorites.status).toBe('loading')

    act(() => listeners[0].next({ ids: ['stale'], fromCache: false }))
    expect(ids(store)).toEqual([])
    act(() => listeners[1].next({ ids: ['a'], fromCache: false }))
    expect(ids(store)).toEqual(['a'])
  })

  it('checks all hearts of a page that it cannot know in one query (Issue #84)', async () => {
    const store = signedInStore()
    renderSync(store)
    const cursor = { id: 'a', createdAt: { seconds: 1, nanoseconds: 0 } }
    act(() => listeners[0].next({ ids: ['a'], cursor, fromCache: false }))
    await act(async () => {
      for (const id of ['x', 'y', 'a']) store.dispatch(favoriteCheckWanted(id))
    })
    expect(findFavorites).toHaveBeenCalledExactlyOnceWith('alice', ['x', 'y'])
  })
})

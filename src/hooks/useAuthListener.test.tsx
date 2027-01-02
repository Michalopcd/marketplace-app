// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_UNAVAILABLE_MESSAGE, registerUser } from '../redux/slices/authSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as authService from '../services/authService'
import type { ProfileCheck } from '../services/usersService'
import type { AuthUser } from '../types/auth'
import { useAuthListener } from './useAuthListener'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

vi.mock('../services/usersService', () => ({
  checkAndRepairProfile: vi.fn().mockResolvedValue({ status: 'ready' }),
}))

const subscribe = vi.mocked(authService.subscribeToAuthChanges)
const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }

function renderListener(store: AppStore = setupStore()) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return { store, ...renderHook(() => useAuthListener(), { wrapper }) }
}

/** The callback the hook passed to the service on its latest subscription. */
function lastListener(): (user: AuthUser | null) => void {
  const call = subscribe.mock.calls.at(-1)
  if (!call) throw new Error('useAuthListener did not subscribe')
  return call[0]
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useAuthListener', () => {
  it('subscribes once on mount and stays in "checking" until the first event', () => {
    subscribe.mockReturnValue(vi.fn())
    const { store } = renderListener()

    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(store.getState().auth.status).toBe('checking')
  })

  it('restores the session reported by Firebase (e.g. after a page reload)', () => {
    subscribe.mockReturnValue(vi.fn())
    const { store } = renderListener()

    act(() => lastListener()(anna))

    expect(store.getState().auth.status).toBe('authenticated')
    expect(store.getState().auth.user).toEqual(anna)
    expect(store.getState().auth.error).toBeNull()
  })

  it('takes the photo from the profile the check has read anyway (Issue #84)', async () => {
    subscribe.mockReturnValue(vi.fn())
    const { checkAndRepairProfile } = await import('../services/usersService')
    vi.mocked(checkAndRepairProfile).mockResolvedValueOnce({ status: 'ready', avatarUrl: 'https://img/a.webp' })
    const { store } = renderListener()

    await act(async () => lastListener()(anna))

    expect(store.getState().auth.avatarUrl).toBe('https://img/a.webp')
    expect(checkAndRepairProfile).toHaveBeenCalledOnce()
  })

  it('marks the visitor as signed out when there is no session', () => {
    subscribe.mockReturnValue(vi.fn())
    const { store } = renderListener()

    act(() => lastListener()(null))

    expect(store.getState().auth.status).toBe('unauthenticated')
  })

  it('unsubscribes on unmount and invalidates in-flight profile checks', async () => {
    const { checkAndRepairProfile } = await import('../services/usersService')
    const unsubscribe = vi.fn()
    subscribe.mockReturnValue(unsubscribe)
    const { store, unmount } = renderListener()

    let resolveCheck: (val: ProfileCheck) => void
    vi.mocked(checkAndRepairProfile).mockImplementationOnce(
      () => new Promise((r) => { resolveCheck = r }),
    )
    act(() => lastListener()(anna))
    expect(store.getState().auth.profileStatus).toBe('checking')

    unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)

    await act(async () => { resolveCheck!({ status: 'ready' }) })
    expect(store.getState().auth.profileStatus).toBe('checking')
  })

  it('sets profileStatus to error when checkAndRepairProfile rejects', async () => {
    const { checkAndRepairProfile } = await import('../services/usersService')
    subscribe.mockReturnValue(vi.fn())
    vi.mocked(checkAndRepairProfile).mockRejectedValueOnce(new Error('unexpected'))

    const { store } = renderListener()
    await act(async () => { lastListener()(anna) })

    expect(store.getState().auth.profileStatus).toBe('error')
  })

  it('ends "checking" with a message when auth cannot start (e.g. missing configuration)', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    subscribe.mockImplementation(() => {
      throw new Error('Missing Firebase configuration: VITE_FIREBASE_API_KEY.')
    })

    const { store, unmount } = renderListener()

    expect(store.getState().auth.status).toBe('unauthenticated')
    expect(store.getState().auth.user).toBeNull()
    expect(store.getState().auth.error).toBe(AUTH_UNAVAILABLE_MESSAGE)
    expect(consoleError).toHaveBeenCalledWith(
      'Firebase Authentication is unavailable.',
      expect.any(Error),
    )
    expect(() => unmount()).not.toThrow()
  })
})

describe('profile check race (Issue #67)', () => {
  /** Holds the listener's profile check until the test settles it. */
  async function heldCheck() {
    const { checkAndRepairProfile } = await import('../services/usersService')
    let finish: (result: ProfileCheck) => void = () => {}
    vi.mocked(checkAndRepairProfile).mockImplementationOnce(
      () => new Promise((resolve) => { finish = resolve }),
    )
    return { checkAndRepairProfile: vi.mocked(checkAndRepairProfile), finish: (r: 'ready' | 'missing' | 'error') => finish({ status: r }) }
  }
  const registered = (user: AuthUser) => ({
    type: registerUser.fulfilled.type,
    payload: { user, displayNameError: null, firestoreError: null },
  })

  it('registration: the check started before the profile existed cannot turn "ready" into "missing"', async () => {
    subscribe.mockReturnValue(vi.fn())
    const held = await heldCheck()
    const { store } = renderListener()

    // 1. Firebase reports the new account before register() saved the name and profile.
    act(() => lastListener()({ ...anna, displayName: null }))
    expect(store.getState().auth.profileStatus).toBe('checking')
    // 2. register() saved the profile.
    act(() => {
      store.dispatch(registered(anna))
    })
    expect(store.getState().auth.profileStatus).toBe('ready')
    // 3. The older check ends with "missing".
    await act(async () => held.finish('missing'))
    expect(store.getState().auth.profileStatus).toBe('ready')
  })

  it('an Auth event that comes after the registration does not check again (no ready → checking, D2)', async () => {
    subscribe.mockReturnValue(vi.fn())
    const { checkAndRepairProfile } = await import('../services/usersService')
    const { store } = renderListener()
    act(() => {
      store.dispatch(registered(anna))
    })

    const seen: string[] = []
    const stop = store.subscribe(() => seen.push(store.getState().auth.profileStatus))
    act(() => lastListener()(anna))
    stop()

    expect(checkAndRepairProfile).not.toHaveBeenCalled()
    expect(seen).not.toContain('checking')
    expect(store.getState().auth.profileStatus).toBe('ready')
  })

  it('still checks on a normal sign-in, also again for the same account after sign-out', async () => {
    subscribe.mockReturnValue(vi.fn())
    const { checkAndRepairProfile } = await import('../services/usersService')
    vi.mocked(checkAndRepairProfile).mockResolvedValue({ status: 'missing' })
    const { store } = renderListener()
    act(() => {
      store.dispatch(registered(anna))
    })
    act(() => lastListener()(null))

    await act(async () => lastListener()(anna))
    expect(checkAndRepairProfile).toHaveBeenCalledWith(anna.uid, anna.displayName)
    // A really missing profile is reported.
    expect(store.getState().auth.profileStatus).toBe('missing')
    vi.mocked(checkAndRepairProfile).mockResolvedValue({ status: 'ready' })
  })

  it("an account change: A's late result does not reach B", async () => {
    subscribe.mockReturnValue(vi.fn())
    const held = await heldCheck()
    const { checkAndRepairProfile } = await import('../services/usersService')
    const { store } = renderListener()
    const bob: AuthUser = { uid: 'uid-2', email: 'bob@example.com', displayName: 'Bob' }

    act(() => lastListener()(anna))
    vi.mocked(checkAndRepairProfile).mockReturnValueOnce(new Promise(() => {}))
    act(() => lastListener()(bob))
    await act(async () => held.finish('missing'))

    expect(store.getState().auth.user?.uid).toBe('uid-2')
    expect(store.getState().auth.profileStatus).toBe('checking')
  })

  it('a Firestore failure of the current check is still reported as "error"', async () => {
    subscribe.mockReturnValue(vi.fn())
    const { checkAndRepairProfile } = await import('../services/usersService')
    vi.mocked(checkAndRepairProfile).mockResolvedValueOnce({ status: 'error' })
    const { store } = renderListener()

    await act(async () => lastListener()(anna))
    expect(store.getState().auth.profileStatus).toBe('error')
  })
})

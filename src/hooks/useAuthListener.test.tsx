// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_UNAVAILABLE_MESSAGE } from '../redux/slices/authSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as authService from '../services/authService'
import type { AuthUser } from '../types/auth'
import { useAuthListener } from './useAuthListener'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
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

    expect(store.getState().auth).toEqual({ status: 'authenticated', user: anna, error: null })
  })

  it('marks the visitor as signed out when there is no session', () => {
    subscribe.mockReturnValue(vi.fn())
    const { store } = renderListener()

    act(() => lastListener()(null))

    expect(store.getState().auth.status).toBe('unauthenticated')
  })

  it('unsubscribes on unmount', () => {
    const unsubscribe = vi.fn()
    subscribe.mockReturnValue(unsubscribe)
    const { unmount } = renderListener()

    unmount()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('ends "checking" with a message when auth cannot start (e.g. missing configuration)', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    subscribe.mockImplementation(() => {
      throw new Error('Missing Firebase configuration: VITE_FIREBASE_API_KEY.')
    })

    const { store, unmount } = renderListener()

    expect(store.getState().auth).toEqual({
      status: 'unauthenticated',
      user: null,
      error: AUTH_UNAVAILABLE_MESSAGE,
    })
    expect(consoleError).toHaveBeenCalledWith(
      'Firebase Authentication is unavailable.',
      expect.any(Error),
    )
    expect(() => unmount()).not.toThrow()
  })
})

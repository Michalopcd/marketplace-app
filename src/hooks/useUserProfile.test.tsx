
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthState } from '../redux/slices/authSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as usersService from '../services/usersService'
import type { AuthUser } from '../types/auth'
import { NAME_MAX_LENGTH } from '../utils/authSchemas'
import { useUserProfile } from './useUserProfile'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

vi.mock('../services/usersService', () => ({
  ensureUserProfile: vi.fn().mockResolvedValue(undefined),
}))

const anna: AuthUser = {
  uid: 'uid-1',
  email: 'anna@example.com',
  displayName: 'Anna',
}

const annaNoName: AuthUser = {
  ...anna,
  displayName: null,
}

function makeState(overrides: Partial<AuthState> = {}): AuthState {
  return {
    status: 'authenticated',
    user: anna,
    error: null,
    profileStatus: 'error',
    ...overrides,
  }
}

function renderProfile(store: AppStore) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )

  return renderHook(() => useUserProfile(), { wrapper })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(usersService.ensureUserProfile).mockResolvedValue(null)
})

describe('useUserProfile', () => {
  it('returns current profileStatus from Redux', () => {
    const store = setupStore({
      auth: makeState({ profileStatus: 'missing' }),
    })

    const { result } = renderProfile(store)

    expect(result.current.profileStatus).toBe('missing')
  })

  it('needsName is true when displayName is null and profile is not ready', () => {
    const store = setupStore({
      auth: makeState({
        user: annaNoName,
        profileStatus: 'error',
      }),
    })

    const { result } = renderProfile(store)

    expect(result.current.needsName).toBe(true)
  })

  it('needsName is false when displayName is valid', () => {
    const store = setupStore({
      auth: makeState({
        user: anna,
        profileStatus: 'error',
      }),
    })

    const { result } = renderProfile(store)

    expect(result.current.needsName).toBe(false)
  })

  it('needsName is true when displayName exceeds maximum length', () => {
    const store = setupStore({
      auth: makeState({
        user: {
          ...anna,
          displayName: 'A'.repeat(NAME_MAX_LENGTH + 1),
        },
        profileStatus: 'error',
      }),
    })

    const { result } = renderProfile(store)

    expect(result.current.needsName).toBe(true)
  })

  it('needsName is false when profileStatus is ready', () => {
    const store = setupStore({
      auth: makeState({
        user: annaNoName,
        profileStatus: 'ready',
      }),
    })

    const { result } = renderProfile(store)

    expect(result.current.needsName).toBe(false)
  })

  it('needsName is false when profileStatus is repairing', () => {
    const store = setupStore({
      auth: makeState({
        user: annaNoName,
        profileStatus: 'repairing',
      }),
    })

    const { result } = renderProfile(store)

    expect(result.current.needsName).toBe(false)
  })

  it('retryProfile passes form name when provided', async () => {
    const store = setupStore({
      auth: makeState({ user: annaNoName }),
    })

    const { result } = renderProfile(store)

    await act(async () => {
      await result.current.retryProfile('Kasia')
    })

    expect(usersService.ensureUserProfile).toHaveBeenCalledWith(
      'uid-1',
      'Kasia',
    )
  })

  it('retryProfile uses displayName when no form name is provided', async () => {
    const store = setupStore({
      auth: makeState({ user: anna }),
    })

    const { result } = renderProfile(store)

    await act(async () => {
      await result.current.retryProfile()
    })

    expect(usersService.ensureUserProfile).toHaveBeenCalledWith(
      'uid-1',
      'Anna',
    )
  })

  it('retryProfile transitions profileStatus to repairing then ready', async () => {
    let finishRequest: (() => void) | undefined

    vi.mocked(usersService.ensureUserProfile).mockImplementationOnce(
      () =>
        new Promise<null>((resolve) => {
          finishRequest = () => resolve(null)
        }),
    )

    const store = setupStore({
      auth: makeState({ profileStatus: 'error' }),
    })

    const { result } = renderProfile(store)

    let retryPromise: Promise<void> | undefined

    act(() => {
      retryPromise = result.current.retryProfile('Anna')
    })

    expect(store.getState().auth.profileStatus).toBe('repairing')

    expect(usersService.ensureUserProfile).toHaveBeenCalledWith(
      'uid-1',
      'Anna',
    )

    expect(finishRequest).toBeDefined()
    expect(retryPromise).toBeDefined()

    await act(async () => {
      finishRequest?.()
      await retryPromise
    })

    expect(store.getState().auth.profileStatus).toBe('ready')
  })

  it('retryProfile transitions profileStatus to error on failure', async () => {
    vi.mocked(usersService.ensureUserProfile).mockRejectedValueOnce(
      new Error('Firestore down'),
    )

    const store = setupStore({
      auth: makeState({ profileStatus: 'missing' }),
    })

    const { result } = renderProfile(store)

    await act(async () => {
      await expect(
        result.current.retryProfile('Anna'),
      ).rejects.toBeDefined()
    })

    expect(store.getState().auth.profileStatus).toBe('error')
  })
})

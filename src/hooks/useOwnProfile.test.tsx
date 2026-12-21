// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as usersService from '../services/usersService'
import type { PublicUser } from '../types/user'
import { OWN_PROFILE_ERROR, useOwnProfile } from './useOwnProfile'

const profile: PublicUser = {
  id: 'uid-1',
  name: 'Anna Nowak',
  avatarUrl: null,
  bio: 'Lubię rowery.',
  location: 'Kraków',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useOwnProfile (Issue #57)', () => {
  it('loads the profile from Firestore on mount', async () => {
    const spy = vi.spyOn(usersService, 'getPublicUser').mockResolvedValue(profile)
    const { result } = renderHook(() => useOwnProfile('uid-1'))

    expect(result.current).toMatchObject({ profile: null, isLoading: true, error: null })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current).toMatchObject({ profile, error: null })
    expect(spy).toHaveBeenCalledWith('uid-1')
  })

  it('reads the profile again on every visit (a new mount)', async () => {
    const spy = vi.spyOn(usersService, 'getPublicUser').mockResolvedValue(profile)
    const first = renderHook(() => useOwnProfile('uid-1'))
    await waitFor(() => expect(first.result.current.isLoading).toBe(false))
    first.unmount()

    renderHook(() => useOwnProfile('uid-1'))
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
  })

  // Issue #71: the hook reads only after the session check said "ready", so a
  // missing document here is a failed read, never a loaded profile.
  it('reports a profile that cannot be read after the check as an error, and reads again on retry (#71)', async () => {
    const spy = vi.spyOn(usersService, 'getPublicUser').mockResolvedValueOnce(null).mockResolvedValueOnce(profile)
    const { result } = renderHook(() => useOwnProfile('uid-1'))
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current).toMatchObject({ profile: null, error: OWN_PROFILE_ERROR })

    act(() => result.current.retry())

    await waitFor(() => expect(result.current.profile).toEqual(profile))
    expect(result.current.error).toBeNull()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('shows an error and loads again on retry', async () => {
    const spy = vi.spyOn(usersService, 'getPublicUser')
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce(profile)
    const { result } = renderHook(() => useOwnProfile('uid-1'))
    await waitFor(() => expect(result.current.error).toBe(OWN_PROFILE_ERROR))

    act(() => result.current.retry())

    expect(result.current.isLoading).toBe(true)
    await waitFor(() => expect(result.current.profile).toEqual(profile))
    expect(result.current.error).toBeNull()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('ignores a late answer for a previous user', async () => {
    const late = deferred<PublicUser | null>()
    vi.spyOn(usersService, 'getPublicUser').mockImplementation((uid) =>
      uid === 'old' ? late.promise : Promise.resolve(profile))
    const { result, rerender } = renderHook(({ uid }) => useOwnProfile(uid), { initialProps: { uid: 'old' } })

    rerender({ uid: 'uid-1' })
    await waitFor(() => expect(result.current.profile).toEqual(profile))
    await act(async () => late.resolve({ ...profile, id: 'old', name: 'Stary' }))

    expect(result.current.profile).toEqual(profile)
  })

  it('works under StrictMode and does nothing without a user', async () => {
    const spy = vi.spyOn(usersService, 'getPublicUser').mockResolvedValue(profile)
    const { result } = renderHook(() => useOwnProfile('uid-1'), { wrapper: StrictMode })
    await waitFor(() => expect(result.current.profile).toEqual(profile))

    spy.mockClear()
    const none = renderHook(() => useOwnProfile(null))
    expect(none.result.current).toMatchObject({ profile: null, isLoading: false, error: null })
    expect(spy).not.toHaveBeenCalled()
  })
})

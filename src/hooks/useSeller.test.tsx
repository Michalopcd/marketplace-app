// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as usersService from '../services/usersService'
import type { PublicUser } from '../types/user'
import { useSeller } from './useSeller'

const anna: PublicUser = {
  id: 'user-1',
  name: 'Anna Kowalska',
  avatarUrl: null,
  bio: 'Bio',
  location: 'Warszawa',
  createdAt: '2025-03-12T09:15:00.000Z',
  updatedAt: '2025-03-12T09:15:00.000Z',
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useSeller', () => {
  it('loads the seller', async () => {
    vi.spyOn(usersService, 'getPublicUser').mockResolvedValue(anna)
    const { result } = renderHook(() => useSeller('user-1'))

    expect(result.current).toEqual({ seller: null, isLoading: true, error: null })

    await waitFor(() => expect(result.current.seller).toEqual(anna))
    expect(result.current.isLoading).toBe(false)
  })

  it('reports a missing seller as null without an error', async () => {
    vi.spyOn(usersService, 'getPublicUser').mockResolvedValue(null)
    const { result } = renderHook(() => useSeller('user-404'))

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current).toEqual({ seller: null, isLoading: false, error: null })
  })

  it('reports a failed request', async () => {
    vi.spyOn(usersService, 'getPublicUser').mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useSeller('user-1'))

    await waitFor(() =>
      expect(result.current.error).toBe('Nie udało się pobrać danych sprzedającego.'),
    )
    expect(result.current.seller).toBeNull()
  })

  it('does nothing without a seller id', () => {
    const spy = vi.spyOn(usersService, 'getPublicUser')
    const { result } = renderHook(() => useSeller(null))

    expect(result.current).toEqual({ seller: null, isLoading: false, error: null })
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores a late answer for a previous seller', async () => {
    let resolveFirst: (user: PublicUser) => void = () => {}
    vi.spyOn(usersService, 'getPublicUser')
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce({ ...anna, id: 'user-2', name: 'Piotr' })
    const { result, rerender } = renderHook(({ id }) => useSeller(id), {
      initialProps: { id: 'user-1' },
    })

    rerender({ id: 'user-2' })
    await waitFor(() => expect(result.current.seller?.name).toBe('Piotr'))
    resolveFirst(anna)
    await Promise.resolve()

    expect(result.current.seller?.name).toBe('Piotr')
  })
})

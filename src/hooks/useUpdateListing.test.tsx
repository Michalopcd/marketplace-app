// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initialListingsState, selectFirestoreListing } from '../redux/slices/listingsSlice'
import { setupStore } from '../redux/store'
import type { Listing } from '../types/listing'
import type { ImageChanges } from '../services/listingsService'
import { useUpdateListing } from './useUpdateListing'

vi.mock('../services/listingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/listingsService')>()
  return { ...actual, updateListing: vi.fn() }
})

const { updateListing: mockedUpdateListing } = await import('../services/listingsService')
const mockedUpdate = vi.mocked(mockedUpdateListing)

const INPUT = { title: 'T', description: 'D', price: 1, category: 'other' as const, condition: 'new' as const }
const IMAGE_CHANGES: ImageChanges = { kept: [], added: [], removed: [] }

const UPDATED_LISTING: Listing = {
  id: 'listing-1',
  userId: 'u1',
  title: 'Updated title',
  description: 'Updated description',
  price: 30,
  category: 'electronics',
  condition: 'good',
  images: [],
  isSold: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
}

afterEach(() => vi.clearAllMocks())

function renderUpdate() {
  const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded' } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return { store, ...renderHook(() => useUpdateListing(), { wrapper }) }
}

describe('useUpdateListing', () => {
  it('updates a listing and stores it in Redux', async () => {
    mockedUpdate.mockResolvedValueOnce(UPDATED_LISTING)

    const { result, store } = renderUpdate()

    await act(async () => {
      await result.current.execute('listing-1', INPUT, IMAGE_CHANGES)
    })

    expect(result.current.error).toBeNull()
    expect(selectFirestoreListing(store.getState(), 'listing-1')).toEqual(UPDATED_LISTING)
  })

  it('exposes error on failure', async () => {
    mockedUpdate.mockRejectedValueOnce(new Error('Brak uprawnień'))

    const { result } = renderUpdate()

    await act(async () => {
      try { await result.current.execute('listing-1', INPUT, IMAGE_CHANGES) } catch { /* expected */ }
    })

    expect(result.current.error).toBe('Brak uprawnień')
    expect(result.current.isLoading).toBe(false)
  })

  it('blocks concurrent calls', async () => {
    let resolve!: (v: Listing) => void
    mockedUpdate.mockReturnValueOnce(
      new Promise<Listing>((r) => { resolve = r }),
    )

    const { result } = renderUpdate()

    const first = act(async () => {
      await result.current.execute('listing-1', INPUT, IMAGE_CHANGES)
    })

    let secondError: Error | undefined
    await act(async () => {
      try { await result.current.execute('listing-1', INPUT, IMAGE_CHANGES) } catch (e) { secondError = e as Error }
    })

    expect(secondError?.message).toBe('Operacja już trwa.')

    resolve(UPDATED_LISTING)
    await first
  })

  it('passes progress through and allows a retry after a failure', async () => {
    mockedUpdate
      .mockRejectedValueOnce(new Error('Brak połączenia'))
      .mockImplementationOnce(async (_id, _input, _changes, onProgress) => {
        onProgress?.(50)
        return UPDATED_LISTING
      })

    const { result } = renderUpdate()

    await act(async () => {
      await result.current.execute('listing-1', INPUT, IMAGE_CHANGES).catch(() => {})
    })
    expect(result.current.error).toBe('Brak połączenia')

    await act(async () => {
      await result.current.execute('listing-1', INPUT, IMAGE_CHANGES)
    })

    expect(result.current.error).toBeNull()
    expect(result.current.progress).toBe(50)
  })

  it('finishes quietly when the page was left during the save', async () => {
    let reject!: (error: Error) => void
    mockedUpdate.mockReturnValueOnce(new Promise<Listing>((_r, rj) => { reject = rj }))

    const { result, unmount } = renderUpdate()

    let pending!: Promise<Listing>
    act(() => {
      pending = result.current.execute('listing-1', INPUT, IMAGE_CHANGES)
    })
    unmount()

    reject(new Error('Brak połączenia'))
    await expect(pending).rejects.toThrow('Brak połączenia')
  })
})

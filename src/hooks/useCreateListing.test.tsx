// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initialListingsState, selectFirestoreListing } from '../redux/slices/listingsSlice'
import { setupStore } from '../redux/store'
import type { Listing } from '../types/listing'
import { useCreateListing } from './useCreateListing'

vi.mock('../services/listingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/listingsService')>()
  return { ...actual, createListing: vi.fn() }
})

const { createListing: mockedCreateListing } = await import('../services/listingsService')
const mockedCreate = vi.mocked(mockedCreateListing)

const INPUT = { userId: 'u1', title: 'T', description: 'D', price: 1, category: 'other' as const, condition: 'new' as const }

const CREATED_LISTING: Listing = {
  id: 'new-1',
  userId: 'u1',
  title: 'Created',
  description: 'A new listing',
  price: 25,
  category: 'electronics',
  condition: 'new',
  images: [],
  isSold: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

afterEach(() => vi.clearAllMocks())

function renderCreate() {
  const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded' } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return { store, ...renderHook(() => useCreateListing(), { wrapper }) }
}

describe('useCreateListing', () => {
  it('creates a listing and updates Redux', async () => {
    mockedCreate.mockResolvedValueOnce(CREATED_LISTING)

    const { result, store } = renderCreate()

    await act(async () => {
      await result.current.execute(
        { userId: 'u1', title: 'Created', description: 'A new listing', price: 25, category: 'electronics', condition: 'new' },
        [],
      )
    })

    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(selectFirestoreListing(store.getState(), 'new-1')).toEqual(CREATED_LISTING)
  })

  it('exposes error on failure', async () => {
    mockedCreate.mockRejectedValueOnce(new Error('Brak uprawnień'))

    const { result } = renderCreate()

    await act(async () => {
      try { await result.current.execute(INPUT, []) } catch { /* expected */ }
    })

    expect(result.current.error).toBe('Brak uprawnień')
    expect(result.current.isLoading).toBe(false)
  })

  it('blocks concurrent calls', async () => {
    let resolve!: (v: Listing) => void
    mockedCreate.mockReturnValueOnce(
      new Promise<Listing>((r) => { resolve = r }),
    )

    const { result } = renderCreate()

    let firstDone = false
    const first = act(async () => {
      await result.current.execute(INPUT, [])
      firstDone = true
    })

    let secondError: Error | undefined
    await act(async () => {
      try { await result.current.execute(INPUT, []) } catch (e) { secondError = e as Error }
    })

    expect(secondError?.message).toBe('Operacja już trwa.')

    resolve(CREATED_LISTING)
    await first
    expect(firstDone).toBe(true)
  })

  it('resets error', async () => {
    mockedCreate.mockRejectedValueOnce(new Error('fail'))

    const { result } = renderCreate()

    await act(async () => {
      try { await result.current.execute(INPUT, []) } catch { /* expected */ }
    })

    expect(result.current.error).toBe('fail')

    act(() => result.current.reset())
    expect(result.current.error).toBeNull()
    expect(result.current.progress).toBe(0)
  })
})

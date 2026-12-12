
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  initialListingsState,
  listingUpserted,
  selectFirestoreListing,
} from '../redux/slices/listingsSlice'
import { setupStore } from '../redux/store'
import {
  ListingPartiallyDeletedError,
  deleteListing,
} from '../services/listingsService'
import type { Listing } from '../types/listing'
import { useDeleteListing } from './useDeleteListing'

vi.mock('../services/listingsService', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../services/listingsService')
    >()

  return {
    ...actual,
    deleteListing: vi.fn(),
  }
})

const mockedDelete = vi.mocked(deleteListing)

const LISTING: Listing = {
  id: 'del-1',
  userId: 'u1',
  title: 'To delete',
  description: 'Will be deleted',
  price: 10,
  category: 'other',
  condition: 'fair',
  images: [],
  isSold: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

afterEach(() => {
  vi.resetAllMocks()
})

function renderDelete() {
  const store = setupStore({
    listings: {
      ...initialListingsState,
      status: 'succeeded',
    },
  })

  store.dispatch(listingUpserted(LISTING))

  const wrapper = ({
    children,
  }: {
    children: ReactNode
  }) => (
    <Provider store={store}>
      {children}
    </Provider>
  )

  return {
    store,
    ...renderHook(() => useDeleteListing(), {
      wrapper,
    }),
  }
}

describe('useDeleteListing', () => {
  it('deletes a listing and removes it from Redux', async () => {
    mockedDelete.mockResolvedValueOnce(undefined)

    const { result, store } = renderDelete()

    expect(
      selectFirestoreListing(store.getState(), 'del-1'),
    ).not.toBeNull()

    await act(async () => {
      await result.current.execute(LISTING)
    })

    expect(result.current.error).toBeNull()

    expect(
      selectFirestoreListing(store.getState(), 'del-1'),
    ).toBeNull()
  })

  it('exposes error on failure and keeps listing in Redux', async () => {
    mockedDelete.mockRejectedValueOnce(
      new Error('Brak uprawnień'),
    )

    const { result, store } = renderDelete()

    await act(async () => {
      try {
        await result.current.execute(LISTING)
      } catch {
        // Expected error.
      }
    })

    expect(result.current.error).toBe(
      'Brak uprawnień',
    )

    expect(
      selectFirestoreListing(store.getState(), 'del-1'),
    ).not.toBeNull()
  })

  it('removes listing from Redux after partial deletion', async () => {
    const partialError =
      new ListingPartiallyDeletedError(
        new Error('Storage unavailable'),
      )

    mockedDelete.mockRejectedValueOnce(partialError)

    const { result, store } = renderDelete()

    let caughtError: unknown

    await act(async () => {
      try {
        await result.current.execute(LISTING)
      } catch (error) {
        caughtError = error
      }
    })

    expect(caughtError).toBe(partialError)

    expect(result.current.error).toBe(
      'Ogłoszenie zostało usunięte, ale nie udało się usunąć jego zdjęć.',
    )

    expect(
      selectFirestoreListing(store.getState(), 'del-1'),
    ).toBeNull()

    expect(result.current.isLoading).toBe(false)
  })

  it('blocks concurrent calls', async () => {
    let resolveDelete!: () => void

    mockedDelete.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve
        }),
    )

    const { result } = renderDelete()

    let firstPromise!: Promise<void>

    // Start the first operation synchronously without
    // opening an unawaited async act() scope.
    act(() => {
      firstPromise = result.current.execute(LISTING)
    })

    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      await expect(
        result.current.execute(LISTING),
      ).rejects.toThrow('Operacja już trwa.')
    })

    await act(async () => {
      resolveDelete()
      await firstPromise
    })

    expect(mockedDelete).toHaveBeenCalledTimes(1)
    expect(result.current.isLoading).toBe(false)
  })

  it('resets error', async () => {
    mockedDelete.mockRejectedValueOnce(
      new Error('fail'),
    )

    const { result } = renderDelete()

    await act(async () => {
      try {
        await result.current.execute(LISTING)
      } catch {
        // Expected error.
      }
    })

    expect(result.current.error).toBe('fail')

    act(() => {
      result.current.reset()
    })

    expect(result.current.error).toBeNull()
  })
})

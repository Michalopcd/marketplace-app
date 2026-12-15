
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

  it('treats a partial deletion as a success: the document is gone', async () => {
    mockedDelete.mockRejectedValueOnce(
      new ListingPartiallyDeletedError(new Error('Storage unavailable')),
    )

    const { result, store } = renderDelete()
    const onDeleted = vi.fn()

    let outcome: unknown

    await act(async () => {
      outcome = await result.current.execute(LISTING, { onDeleted })
    })

    expect(outcome).toEqual({ filesLeft: true })
    expect(onDeleted).toHaveBeenCalledWith({ filesLeft: true })
    // No "nie udało się usunąć" for a listing that no longer exists.
    expect(result.current.error).toBeNull()
    expect(selectFirestoreListing(store.getState(), 'del-1')).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  it('reports a full deletion with no files left', async () => {
    mockedDelete.mockResolvedValueOnce(undefined)

    const { result } = renderDelete()

    let outcome: unknown

    await act(async () => {
      outcome = await result.current.execute(LISTING)
    })

    expect(outcome).toEqual({ filesLeft: false })
  })

  it('runs onDeleted before the listing leaves the store', async () => {
    mockedDelete.mockResolvedValueOnce(undefined)

    const { result, store } = renderDelete()
    let presentDuringCallback: boolean | null = null

    await act(async () => {
      await result.current.execute(LISTING, {
        onDeleted: async () => {
          presentDuringCallback =
            selectFirestoreListing(store.getState(), 'del-1') !== null
        },
      })
    })

    expect(presentDuringCallback).toBe(true)
    expect(selectFirestoreListing(store.getState(), 'del-1')).toBeNull()
  })

  it('does not call onDeleted when the document could not be deleted', async () => {
    mockedDelete.mockRejectedValueOnce(new Error('Brak połączenia'))

    const { result } = renderDelete()
    const onDeleted = vi.fn()

    await act(async () => {
      await expect(
        result.current.execute(LISTING, { onDeleted }),
      ).rejects.toThrow('Brak połączenia')
    })

    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('allows a retry after a failure', async () => {
    mockedDelete
      .mockRejectedValueOnce(new Error('Brak połączenia'))
      .mockResolvedValueOnce(undefined)

    const { result, store } = renderDelete()

    await act(async () => {
      await result.current.execute(LISTING).catch(() => {})
    })

    expect(result.current.error).toBe('Brak połączenia')

    await act(async () => {
      await result.current.execute(LISTING)
    })

    expect(result.current.error).toBeNull()
    expect(mockedDelete).toHaveBeenCalledTimes(2)
    expect(selectFirestoreListing(store.getState(), 'del-1')).toBeNull()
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

    let firstPromise!: Promise<unknown>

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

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

const mockIsFirestoreAvailable = vi.fn(() => true)

vi.mock('../services/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/firebase')>()
  return { ...actual, isFirestoreAvailable: () => mockIsFirestoreAvailable() }
})

const { createListing: mockedCreateListing, ListingCreationCancelledError } = await import(
  '../services/listingsService'
)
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
  it('reports publishing as available in emulator mode', () => {
    mockIsFirestoreAvailable.mockReturnValue(true)

    const { result } = renderCreate()

    expect(result.current.isAvailable).toBe(true)
  })

  it('reports publishing as unavailable without Firestore', () => {
    mockIsFirestoreAvailable.mockReturnValue(false)

    const { result } = renderCreate()

    expect(result.current.isAvailable).toBe(false)
  })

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

  it('retries after a failed publish and clears the error', async () => {
    mockedCreate
      .mockRejectedValueOnce(new Error('Nie udało się zapisać ogłoszenia.'))
      .mockResolvedValueOnce(CREATED_LISTING)

    const { result, store } = renderCreate()

    await act(async () => {
      try { await result.current.execute(INPUT, []) } catch { /* expected */ }
    })
    expect(result.current.error).toBe('Nie udało się zapisać ogłoszenia.')

    let listing: Listing | null = null
    await act(async () => {
      listing = await result.current.execute(INPUT, [])
    })

    expect(listing).toEqual(CREATED_LISTING)
    expect(result.current.error).toBeNull()
    expect(mockedCreate).toHaveBeenCalledTimes(2)
    expect(selectFirestoreListing(store.getState(), 'new-1')).toEqual(CREATED_LISTING)
  })
})

/** Makes the mocked service behave like the real one: it rejects once the signal aborts. */
function createListingUntilAborted(cleanupFailed = false) {
  mockedCreate.mockImplementationOnce(
    (_input, _images, _onProgress, options) =>
      new Promise<Listing>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () =>
          reject(new ListingCreationCancelledError(cleanupFailed)),
        )
      }),
  )
}

describe('useCreateListing – cancellation', () => {
  it('passes an abort signal and a saving callback to the service', async () => {
    mockedCreate.mockResolvedValueOnce(CREATED_LISTING)
    const { result } = renderCreate()

    await act(async () => {
      await result.current.execute(INPUT, [])
    })

    const options = mockedCreate.mock.calls[0][3]
    expect(options?.signal).toBeInstanceOf(AbortSignal)
    expect(options?.onSaving).toBeTypeOf('function')
  })

  it('cancels a running publish: resolves with null and shows a notice, not an error', async () => {
    createListingUntilAborted()
    const { result, store } = renderCreate()

    let pending!: Promise<Listing | null>
    act(() => {
      pending = result.current.execute(INPUT, [])
    })
    expect(result.current.stage).toBe('uploading')

    let outcome: Listing | null | undefined
    await act(async () => {
      result.current.cancel()
      outcome = await pending
    })

    expect(outcome).toBeNull()
    expect(result.current.error).toBeNull()
    expect(result.current.cancelNotice).toEqual({
      message: 'Publikacja została anulowana.',
      cleanupFailed: false,
    })
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isCancelling).toBe(false)
    expect(result.current.stage).toBe('idle')
    expect(selectFirestoreListing(store.getState(), 'new-1')).toBeNull()
  })

  it('shows the cancelling state until the cleanup finishes', async () => {
    let finishCleanup!: () => void
    mockedCreate.mockImplementationOnce(
      (_input, _images, _onProgress, options) =>
        new Promise<Listing>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => {
            finishCleanup = () => reject(new ListingCreationCancelledError(false))
          })
        }),
    )
    const { result } = renderCreate()

    let pending!: Promise<Listing | null>
    act(() => {
      pending = result.current.execute(INPUT, [])
    })
    act(() => result.current.cancel())

    expect(result.current.isCancelling).toBe(true)
    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      finishCleanup()
      await pending
    })
    expect(result.current.isCancelling).toBe(false)
  })

  it('reports a cancel whose cleanup failed', async () => {
    createListingUntilAborted(true)
    const { result } = renderCreate()

    let pending!: Promise<Listing | null>
    act(() => {
      pending = result.current.execute(INPUT, [])
    })
    await act(async () => {
      result.current.cancel()
      await pending
    })

    expect(result.current.cancelNotice?.cleanupFailed).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('does nothing once the save has started', async () => {
    let finish!: () => void
    let signal: AbortSignal | undefined
    mockedCreate.mockImplementationOnce(
      (_input, _images, _onProgress, options) =>
        new Promise<Listing>((resolve) => {
          signal = options?.signal
          options?.onSaving?.()
          finish = () => resolve(CREATED_LISTING)
        }),
    )
    const { result } = renderCreate()

    let pending!: Promise<Listing | null>
    act(() => {
      pending = result.current.execute(INPUT, [])
    })
    expect(result.current.stage).toBe('saving')

    act(() => result.current.cancel())
    expect(signal?.aborted).toBe(false)
    expect(result.current.isCancelling).toBe(false)

    let outcome: Listing | null | undefined
    await act(async () => {
      finish()
      outcome = await pending
    })
    expect(outcome).toEqual(CREATED_LISTING)
  })

  it('cancels the running publish when the component unmounts', async () => {
    let signal: AbortSignal | undefined
    mockedCreate.mockImplementationOnce(
      (_input, _images, _onProgress, options) =>
        new Promise<Listing>(() => {
          signal = options?.signal
        }),
    )
    const { result, unmount } = renderCreate()

    act(() => {
      void result.current.execute(INPUT, [])
    })
    expect(signal?.aborted).toBe(false)

    unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('clears the cancel notice when publishing again', async () => {
    createListingUntilAborted()
    mockedCreate.mockResolvedValueOnce(CREATED_LISTING)
    const { result } = renderCreate()

    let pending!: Promise<Listing | null>
    act(() => {
      pending = result.current.execute(INPUT, [])
    })
    await act(async () => {
      result.current.cancel()
      await pending
    })
    expect(result.current.cancelNotice).not.toBeNull()

    await act(async () => {
      await result.current.execute(INPUT, [])
    })
    expect(result.current.cancelNotice).toBeNull()
  })

  it('ignores cancel when nothing is running', () => {
    const { result } = renderCreate()

    act(() => result.current.cancel())

    expect(result.current.isCancelling).toBe(false)
    expect(mockedCreate).not.toHaveBeenCalled()
  })
})

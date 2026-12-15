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
import type { Listing } from '../types/listing'
import { useToggleSold } from './useToggleSold'

vi.mock('../services/listingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/listingsService')>()
  return { ...actual, setListingSold: vi.fn() }
})

const { setListingSold: mockedSetSold } = await import('../services/listingsService')
const mockedToggle = vi.mocked(mockedSetSold)

const LISTING: Listing = {
  id: 'toggle-1',
  userId: 'u1',
  title: 'Toggle item',
  description: 'For testing toggle',
  price: 10,
  category: 'other',
  condition: 'new',
  images: [],
  isSold: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

afterEach(() => vi.clearAllMocks())

function renderToggle() {
  const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded' } })
  store.dispatch(listingUpserted(LISTING))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return { store, ...renderHook(() => useToggleSold(), { wrapper }) }
}

describe('useToggleSold', () => {
  // E.g. an edit saved on the same page while the status request was running.
  it('keeps changes stored while the request ran, changing only the status', async () => {
    let finish!: () => void
    mockedToggle.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))

    const { result, store } = renderToggle()

    let pending!: Promise<void>
    act(() => {
      pending = result.current.execute(LISTING)
    })
    act(() => {
      store.dispatch(listingUpserted({ ...LISTING, title: 'Tytuł zapisany w międzyczasie' }))
    })
    await act(async () => {
      finish()
      await pending
    })

    const stored = selectFirestoreListing(store.getState(), 'toggle-1')
    expect(stored?.title).toBe('Tytuł zapisany w międzyczasie')
    expect(stored?.isSold).toBe(true)
  })

  it('toggles isSold from false to true', async () => {
    mockedToggle.mockResolvedValueOnce(undefined)

    const { result, store } = renderToggle()

    await act(async () => {
      await result.current.execute(LISTING)
    })

    expect(result.current.error).toBeNull()
    const updated = selectFirestoreListing(store.getState(), 'toggle-1')
    expect(updated?.isSold).toBe(true)
  })

  it('toggles isSold from true to false', async () => {
    mockedToggle.mockResolvedValueOnce(undefined)

    const soldListing = { ...LISTING, isSold: true }
    const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded' } })
    store.dispatch(listingUpserted(soldListing))
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    )
    const { result } = renderHook(() => useToggleSold(), { wrapper })

    await act(async () => {
      await result.current.execute(soldListing)
    })

    const updated = selectFirestoreListing(store.getState(), 'toggle-1')
    expect(updated?.isSold).toBe(false)
  })

  it('exposes error and does not change Redux on failure', async () => {
    mockedToggle.mockRejectedValueOnce(new Error('Brak uprawnień'))

    const { result, store } = renderToggle()

    await act(async () => {
      try { await result.current.execute(LISTING) } catch { /* expected */ }
    })

    expect(result.current.error).toBe('Brak uprawnień')
    expect(selectFirestoreListing(store.getState(), 'toggle-1')?.isSold).toBe(false)
  })

  it('blocks concurrent calls', async () => {
    let resolve!: () => void
    mockedToggle.mockReturnValueOnce(
      new Promise<void>((r) => { resolve = r }),
    )

    const { result } = renderToggle()

    const first = act(async () => {
      await result.current.execute(LISTING)
    })

    let secondError: Error | undefined
    await act(async () => {
      try { await result.current.execute(LISTING) } catch (e) { secondError = e as Error }
    })

    expect(secondError?.message).toBe('Operacja już trwa.')

    resolve()
    await first
  })

  it('allows a retry after a failure', async () => {
    mockedToggle
      .mockRejectedValueOnce(new Error('Brak połączenia'))
      .mockResolvedValueOnce(undefined)

    const { result, store } = renderToggle()

    await act(async () => {
      await result.current.execute(LISTING).catch(() => {})
    })
    expect(result.current.error).toBe('Brak połączenia')

    await act(async () => {
      await result.current.execute(LISTING)
    })

    expect(result.current.error).toBeNull()
    expect(selectFirestoreListing(store.getState(), 'toggle-1')?.isSold).toBe(true)
  })
})

// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { initialListingsState } from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as listingsService from '../services/listingsService'
import { useListing } from './useListing'

const loadedStore = () =>
  setupStore({
    listings: { ...initialListingsState, status: 'succeeded', items: [...mockListings] },
  })

function renderListing(store: AppStore, id: string | undefined) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return renderHook(() => useListing(id), { wrapper })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useListing', () => {
  it('returns the listing when it is loaded', () => {
    const { result } = renderListing(loadedStore(), 'listing-1')

    expect(result.current.listing?.title).toBe('Wełniany płaszcz oversize')
    expect(result.current).toMatchObject({ isLoading: false, error: null, isNotFound: false })
  })

  it('also returns sold listings (they stay reachable by link)', () => {
    const { result } = renderListing(loadedStore(), 'listing-8')

    expect(result.current.listing?.isSold).toBe(true)
  })

  it('reports an unknown id as not found', () => {
    const { result } = renderListing(loadedStore(), 'listing-404')

    expect(result.current.listing).toBeNull()
    expect(result.current.isNotFound).toBe(true)
  })

  it('treats a missing id as not found', () => {
    const { result } = renderListing(loadedStore(), undefined)

    expect(result.current.isNotFound).toBe(true)
  })

  it('loads the listings on a direct visit, without "not found" in between', async () => {
    vi.spyOn(listingsService, 'getListings').mockResolvedValue([...mockListings])
    const { result } = renderListing(setupStore(), 'listing-5')

    expect(result.current).toMatchObject({ isLoading: true, isNotFound: false, listing: null })

    await waitFor(() => expect(result.current.listing?.id).toBe('listing-5'))
    expect(result.current.isNotFound).toBe(false)
  })

  it('exposes the error and retries', async () => {
    const spy = vi
      .spyOn(listingsService, 'getListings')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([...mockListings])
    const { result } = renderListing(setupStore(), 'listing-1')

    await waitFor(() => expect(result.current.error).toBe('Nie udało się pobrać ogłoszeń.'))
    expect(result.current.isNotFound).toBe(false)

    act(() => result.current.retry())

    await waitFor(() => expect(result.current.listing?.id).toBe('listing-1'))
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

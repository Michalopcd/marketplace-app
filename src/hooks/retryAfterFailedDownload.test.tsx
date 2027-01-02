// @vitest-environment jsdom
import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authReducer, initialAuthState } from '../redux/slices/authSlice'
import { favoritesReducer, initialFavoritesState } from '../redux/slices/favoritesSlice'
import { listingResultsReducer } from '../redux/slices/listingResultsSlice'
import { listingsReducer } from '../redux/slices/listingsSlice'
import { useFavoriteListings } from './useFavoriteListings'
import { useFavoriteToggle } from './useFavoriteToggle'
import { useFeaturedListings } from './useFeaturedListings'
import { useListing } from './useListing'
import { useListingsRequest } from './useListingsRequest'
import { useMyListings } from './useMyListings'
import { useOwnProfile } from './useOwnProfile'
import { useUserProfile } from './useUserProfile'

/**
 * Issue #84: when the Firestore code could not be downloaded, Safari can fetch it again only
 * after a reload. Every "Spróbuj ponownie" must therefore ask for one, and must work as
 * before when the failure was something else.
 */
const reloadAfterFailedDownload = vi.hoisted(() => vi.fn())
const subscribeToUserListings = vi.hoisted(() => vi.fn(() => () => {}))
const subscribeToFirstListings = vi.hoisted(() => vi.fn(() => () => {}))
const subscribeToListing = vi.hoisted(() => vi.fn(() => () => {}))
const getPublicUser = vi.hoisted(() => vi.fn(() => new Promise(() => {})))
const ensureUserProfile = vi.hoisted(() => vi.fn(async () => {}))

vi.mock('../services/firestoreLoader', () => ({ reloadAfterFailedDownload }))
vi.mock('../services/listingsService', () => ({ subscribeToFirstListings, subscribeToListing, subscribeToUserListings }))
vi.mock('../services/usersService', () => ({ getPublicUser, ensureUserProfile }))

function setup<T>(useHook: () => T) {
  const store = configureStore({
    reducer: { auth: authReducer, favorites: favoritesReducer, listings: listingsReducer, listingResults: listingResultsReducer },
    preloadedState: {
      auth: {
        ...initialAuthState,
        status: 'authenticated' as const,
        user: { uid: 'anna', email: 'anna@example.com', displayName: 'Anna' },
        profileStatus: 'error' as const,
      },
      favorites: { ...initialFavoritesState, uid: 'anna', status: 'error' as const },
    },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <MemoryRouter>{children}</MemoryRouter>
    </Provider>
  )
  return { store, ...renderHook(useHook, { wrapper }) }
}

/** Each case retries once and returns how many times the data was asked for again. */
const cases: [string, () => Promise<number>][] = [
  ['the listings on HOME and MARKETPLACE', async () => {
    const { result } = setup(useFeaturedListings)
    act(() => result.current.retry())
    return subscribeToFirstListings.mock.calls.length - 1
  }],
  ['one listing', async () => {
    const { result } = setup(() => useListing('listing-1'))
    act(() => result.current.retry())
    return subscribeToListing.mock.calls.length - 1
  }],
  ['all listings', async () => {
    const { store, result } = setup(useListingsRequest)
    act(() => result.current.retry())
    return store.getState().listings.retryCount
  }],
  ['the favorites on FAVORITES', async () => {
    const { store, result } = setup(useFavoriteListings)
    act(() => result.current.retry())
    return store.getState().favorites.retryCount
  }],
  ['the favorites next to a heart', async () => {
    const { store, result } = setup(() => useFavoriteToggle('listing-1'))
    act(() => result.current.onRetry?.())
    return store.getState().favorites.retryCount
  }],
  ['"Moje ogłoszenia"', async () => {
    const { result } = setup(() => useMyListings('anna'))
    act(() => result.current.retry())
    return subscribeToUserListings.mock.calls.length - 1
  }],
  ['the own profile', async () => {
    const { result } = setup(() => useOwnProfile('anna'))
    act(() => result.current.retry())
    return getPublicUser.mock.calls.length - 1
  }],
  ['the profile check', async () => {
    const { result } = setup(useUserProfile)
    await act(() => result.current.retryProfile())
    return ensureUserProfile.mock.calls.length
  }],
]

beforeEach(() => {
  vi.clearAllMocks()
})

describe('"Spróbuj ponownie" (Issue #84)', () => {
  it.each(cases)('for %s leaves the work to the reload after a failed download', async (_name, retry) => {
    reloadAfterFailedDownload.mockReturnValue(true)
    expect(await retry()).toBe(0)
    expect(reloadAfterFailedDownload).toHaveBeenCalledOnce()
  })

  it.each(cases)('for %s asks again without a reload after any other failure', async (_name, retry) => {
    reloadAfterFailedDownload.mockReturnValue(false)
    expect(await retry()).toBe(1)
  })

  it('keeps a name just typed in for the missing profile: no reload', async () => {
    reloadAfterFailedDownload.mockReturnValue(true)
    const { result } = setup(useUserProfile)
    await act(() => result.current.retryProfile('Anna Nowa'))
    expect(ensureUserProfile).toHaveBeenCalledExactlyOnceWith('anna', 'Anna Nowa')
    expect(reloadAfterFailedDownload).not.toHaveBeenCalled()
  })
})

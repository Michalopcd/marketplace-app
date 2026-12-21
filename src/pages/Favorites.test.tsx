// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import type { AuthState } from '../redux/slices/authSlice'
import {
  favoritesReceived,
  favoritesSubscriptionFailed,
  favoritesSubscriptionStarted,
} from '../redux/slices/favoritesSlice'
import { listingsSnapshotReceived, listingsSubscriptionFailed, listingsSubscriptionStarted } from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as favoritesService from '../services/favoritesService'
import type { Listing } from '../types/listing'
import { Favorites } from './Favorites'

const [lamp, chair, bike] = mockListings.slice(0, 3).map(
  (listing, index): Listing => ({ ...listing, id: `l${index}`, userId: 'bob', isSold: false }),
)
const alice: AuthState = {
  status: 'authenticated',
  user: { uid: 'alice', email: 'alice@example.com', displayName: 'Alice' },
  error: null,
  profileStatus: 'ready',
}

function renderPage() {
  const store: AppStore = setupStore({ auth: alice })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/favorites']}>
        <Favorites />
      </MemoryRouter>
    </Provider>,
  )
  return store
}

function deliverFavorites(store: AppStore, ids: string[]) {
  act(() => {
    store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 'f1' }))
    store.dispatch(favoritesReceived({ subscriptionId: 'f1', ids, fromCache: false }))
  })
}

function deliverListings(store: AppStore, listings: Listing[]) {
  act(() => {
    store.dispatch(listingsSubscriptionStarted('L1'))
    store.dispatch(listingsSnapshotReceived({ subscriptionId: 'L1', listings, fromCache: false }))
  })
}

const cardTitles = () =>
  within(screen.getByRole('list')).getAllByRole('heading').map((heading) => heading.textContent)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Favorites page (Issue #59)', () => {
  it('has the page heading and title', () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Ulubione' })).toBeInTheDocument()
    expect(document.title).toContain('Ulubione')
  })

  it('shows the loading state until both favorites and listings have arrived', () => {
    const store = renderPage()
    expect(screen.getByText('Ładowanie ulubionych…')).toBeInTheDocument()

    deliverFavorites(store, [lamp.id])
    expect(screen.getByText('Ładowanie ulubionych…')).toBeInTheDocument()

    deliverListings(store, [lamp])
    expect(screen.queryByText('Ładowanie ulubionych…')).not.toBeInTheDocument()
    expect(cardTitles()).toEqual([lamp.title])
  })

  it('shows the empty state with a call to action to MARKETPLACE', () => {
    const store = renderPage()
    deliverFavorites(store, [])
    deliverListings(store, [lamp])

    expect(screen.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Przeglądaj ogłoszenia' })).toHaveAttribute('href', '/marketplace')
  })

  it('lists the favorites in their saved order, skips deleted listings and marks sold ones', () => {
    const store = renderPage()
    deliverFavorites(store, [bike.id, 'deleted-listing', lamp.id])
    deliverListings(store, [lamp, chair, { ...bike, isSold: true }])

    expect(cardTitles()).toEqual([bike.title, lamp.title])
    const bikeCard = screen.getByRole('heading', { name: bike.title }).closest('article')
    expect(bikeCard && within(bikeCard).getByText('Sprzedane')).toBeInTheDocument()
  })

  it('shows the empty state when every favorite was deleted', () => {
    const store = renderPage()
    deliverFavorites(store, ['deleted-listing'])
    deliverListings(store, [lamp])

    expect(screen.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeInTheDocument()
  })

  it('removes a listing from the page at once, announces it and keeps focus on the page', async () => {
    const remove = vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
    const store = renderPage()
    deliverFavorites(store, [lamp.id, chair.id])
    deliverListings(store, [lamp, chair])

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Ulubione: ${lamp.title}` }))
    })

    expect(remove).toHaveBeenCalledWith('alice', lamp.id)
    expect(cardTitles()).toEqual([chair.title])
    expect(screen.getByRole('heading', { level: 1, name: 'Ulubione' })).toHaveFocus()
    expect(screen.getByText(`Usunięto z ulubionych: ${lamp.title}.`)).toBeInTheDocument()
  })

  it('brings a listing back with a Polish message when its removal fails', async () => {
    vi.spyOn(favoritesService, 'removeFavorite').mockRejectedValue(
      Object.assign(new Error('Firebase: raw'), { code: 'unavailable' }),
    )
    const store = renderPage()
    deliverFavorites(store, [lamp.id])
    deliverListings(store, [lamp])

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Ulubione: ${lamp.title}` }))
    })

    expect(cardTitles()).toEqual([lamp.title])
    expect(screen.getAllByText('Nie udało się zapisać zmiany w ulubionych. Spróbuj ponownie.').length).toBeGreaterThan(0)
    expect(screen.queryByText(/raw/)).not.toBeInTheDocument()
  })

  describe('removal waits for Firestore before announcing success', () => {
    function deferredRemove() {
      let settle: { resolve: () => void; reject: (error: unknown) => void } = {
        resolve: () => {},
        reject: () => {},
      }
      vi.spyOn(favoritesService, 'removeFavorite').mockImplementation(
        () => new Promise<void>((resolve, reject) => (settle = { resolve, reject })),
      )
      return () => settle
    }

    function pressHeart(title: string) {
      const heart = screen.getByRole('button', { name: `Ulubione: ${title}` })
      heart.focus()
      fireEvent.click(heart)
    }

    const status = () => screen.getAllByRole('status').map((region) => region.textContent).join(' ')

    it('hides the card and moves focus to the heading at once, but says nothing while saving', () => {
      deferredRemove()
      const store = renderPage()
      deliverFavorites(store, [lamp.id, chair.id])
      deliverListings(store, [lamp, chair])

      act(() => pressHeart(lamp.title))

      expect(cardTitles()).toEqual([chair.title])
      expect(screen.getByRole('heading', { level: 1, name: 'Ulubione' })).toHaveFocus()
      expect(status()).not.toContain('Usunięto z ulubionych')
    })

    it('announces the removal only after the save succeeds', async () => {
      const settle = deferredRemove()
      const store = renderPage()
      deliverFavorites(store, [lamp.id, chair.id])
      deliverListings(store, [lamp, chair])
      act(() => pressHeart(lamp.title))

      await act(async () => settle().resolve())

      expect(cardTitles()).toEqual([chair.title])
      expect(status()).toContain(`Usunięto z ulubionych: ${lamp.title}.`)
    })

    it('brings the card back with the error and no success message when the save fails', async () => {
      const settle = deferredRemove()
      const store = renderPage()
      deliverFavorites(store, [lamp.id, chair.id])
      deliverListings(store, [lamp, chair])
      act(() => pressHeart(lamp.title))

      await act(async () => settle().reject(Object.assign(new Error('raw'), { code: 'unavailable' })))

      expect(cardTitles()).toEqual([lamp.title, chair.title])
      expect(status()).not.toContain('Usunięto z ulubionych')
      expect(status()).toContain('Nie udało się zapisać zmiany w ulubionych. Spróbuj ponownie.')
      expect(screen.getByRole('heading', { level: 1, name: 'Ulubione' })).toHaveFocus()
    })
  })

  it('shows an error with retry when the favorites cannot be loaded', () => {
    const store = renderPage()
    deliverListings(store, [lamp])
    act(() => {
      store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 'f1' }))
      store.dispatch(favoritesSubscriptionFailed({ subscriptionId: 'f1', error: 'unavailable' }))
    })
    const retries = store.getState().favorites.retryCount

    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))

    expect(screen.getByText('Nie udało się wczytać ulubionych.')).toBeInTheDocument()
    expect(store.getState().favorites.retryCount).toBe(retries + 1)
  })

  it('shows an error with retry when the listings cannot be loaded', () => {
    const store = renderPage()
    deliverFavorites(store, [lamp.id])
    act(() => {
      store.dispatch(listingsSubscriptionStarted('L1'))
      store.dispatch(listingsSubscriptionFailed({ subscriptionId: 'L1', error: 'Nie udało się pobrać ogłoszeń.' }))
    })
    const retries = store.getState().listings.retryCount

    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))

    expect(screen.getByText('Nie udało się pobrać ogłoszeń.')).toBeInTheDocument()
    expect(store.getState().listings.retryCount).toBe(retries + 1)
  })

  it('updates live when a favorite listing is sold or deleted elsewhere', () => {
    const store = renderPage()
    deliverFavorites(store, [lamp.id, chair.id])
    deliverListings(store, [lamp, chair])

    act(() => {
      store.dispatch(listingsSnapshotReceived({ subscriptionId: 'L1', listings: [{ ...chair, isSold: true }], fromCache: false }))
    })

    expect(cardTitles()).toEqual([chair.title])
    expect(screen.getByText('Sprzedane')).toBeInTheDocument()
  })
})

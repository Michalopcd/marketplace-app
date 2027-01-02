// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import type { AuthState } from '../redux/slices/authSlice'
import {
  favoritesReceived,
  favoritesSubscriptionFailed,
  favoritesSubscriptionStarted,
} from '../redux/slices/favoritesSlice'
import { LISTINGS_OFFLINE_ERROR, listingUpserted } from '../redux/slices/listingResultsSlice'
import { setupStore, type AppStore } from '../redux/store'
import * as favoritesService from '../services/favoritesService'
import type { FavoritesCursor } from '../services/favoritesService'
import { fakeCatalog } from '../test/fakeCatalog'
import type { Listing } from '../types/listing'
import { ListingError } from '../utils/listingErrors'
import { FAVORITES_CONTENT } from '../components/favorites/favoritesContent'
import { STALE_DATA_MESSAGE } from '../components/ui/StaleDataNotice'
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

let catalog: ReturnType<typeof fakeCatalog>

function renderPage({ path = '/favorites', store = setupStore({ auth: alice }), strict = false } = {}) {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Favorites />
      </MemoryRouter>
    </Provider>,
    { reactStrictMode: strict },
  )
  return store
}

function deliverFavorites(store: AppStore, ids: string[], cursor?: FavoritesCursor) {
  act(() => {
    store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 'f1' }))
    store.dispatch(favoritesReceived({ subscriptionId: 'f1', ids, cursor, fromCache: false }))
  })
}

beforeEach(() => {
  catalog = fakeCatalog()
})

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

    catalog.emit([lamp])
    expect(screen.queryByText('Ładowanie ulubionych…')).not.toBeInTheDocument()
    expect(cardTitles()).toEqual([lamp.title])
  })

  it('shows the empty state with a call to action to MARKETPLACE', () => {
    const store = renderPage()
    deliverFavorites(store, [])
    catalog.emit([lamp])

    expect(screen.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Przeglądaj ogłoszenia' })).toHaveAttribute('href', '/marketplace')
  })

  it('lists the favorites in their saved order, skips deleted listings and marks sold ones', () => {
    const store = renderPage()
    deliverFavorites(store, [bike.id, 'deleted-listing', lamp.id])
    catalog.emit([lamp, chair, { ...bike, isSold: true }])

    expect(cardTitles()).toEqual([bike.title, lamp.title])
    const bikeCard = screen.getByRole('heading', { name: bike.title }).closest('article')
    expect(bikeCard && within(bikeCard).getByText('Sprzedane')).toBeInTheDocument()
  })

  it('shows the empty state when every favorite was deleted', () => {
    const store = renderPage()
    deliverFavorites(store, ['deleted-listing'])
    catalog.emit([lamp])

    expect(screen.getByRole('heading', { name: 'Nie masz jeszcze ulubionych' })).toBeInTheDocument()
  })

  it('removes a listing from the page at once, announces it and keeps focus on the page', async () => {
    const remove = vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
    const store = renderPage()
    deliverFavorites(store, [lamp.id, chair.id])
    catalog.emit([lamp, chair])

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
    catalog.emit([lamp])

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
      catalog.emit([lamp, chair])

      act(() => pressHeart(lamp.title))

      expect(cardTitles()).toEqual([chair.title])
      expect(screen.getByRole('heading', { level: 1, name: 'Ulubione' })).toHaveFocus()
      expect(status()).not.toContain('Usunięto z ulubionych')
    })

    it('announces the removal only after the save succeeds', async () => {
      const settle = deferredRemove()
      const store = renderPage()
      deliverFavorites(store, [lamp.id, chair.id])
      catalog.emit([lamp, chair])
      act(() => pressHeart(lamp.title))

      await act(async () => settle().resolve())

      expect(cardTitles()).toEqual([chair.title])
      expect(status()).toContain(`Usunięto z ulubionych: ${lamp.title}.`)
    })

    it('brings the card back with the error and no success message when the save fails', async () => {
      const settle = deferredRemove()
      const store = renderPage()
      deliverFavorites(store, [lamp.id, chair.id])
      catalog.emit([lamp, chair])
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
    catalog.emit([lamp])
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
    catalog.fail('Nie udało się pobrać ogłoszeń.')
    expect(screen.getByText('Nie udało się pobrać ogłoszeń.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
    catalog.emit([lamp])

    expect(catalog.byIds).toHaveBeenCalledTimes(2)
    expect(cardTitles()).toEqual([lamp.title])
  })

  it('updates live when a favorite listing is sold or deleted elsewhere', () => {
    const store = renderPage()
    deliverFavorites(store, [lamp.id, chair.id])
    catalog.emit([lamp, chair])

    catalog.emit([{ ...chair, isSold: true }])

    expect(cardTitles()).toEqual([chair.title])
    expect(screen.getByText('Sprzedane')).toBeInTheDocument()
  })

  it('shows listings from the local cache with a notice, and none as an error, not as "no favorites"', () => {
    const store = renderPage()
    deliverFavorites(store, [lamp.id])
    catalog.emit([], true)
    expect(screen.getByText(LISTINGS_OFFLINE_ERROR)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(catalog.byIds).toHaveBeenCalledTimes(2)
    catalog.emit([lamp], true)
    expect(cardTitles()).toEqual([lamp.title])
    expect(screen.getAllByText(STALE_DATA_MESSAGE).length).toBeGreaterThan(0)
  })
})

describe('Favorites pages of 20 (Issue #84)', () => {
  const many = Array.from({ length: 45 }, (_, i): Listing => ({ ...lamp, id: `m${i}`, title: `Rzecz ${i}` }))
  const ids = many.map(({ id }) => id)
  const titles = (from: number, to: number) => many.slice(from, to).map(({ title }) => title)
  const asked = () => catalog.byIds.mock.calls.map(([wanted]) => wanted)
  const more = () => screen.getByRole('button', { name: 'Załaduj więcej' })

  it('reads 20 listings, then 20 more on "Załaduj więcej", and moves the focus to the first new card', () => {
    const store = renderPage()
    deliverFavorites(store, ids)
    catalog.emit(many)

    expect(asked()).toEqual([ids.slice(0, 20)])
    expect(cardTitles()).toEqual(titles(0, 20))
    expect(screen.getByText('Wyświetlono: 20 ofert')).toBeInTheDocument()

    fireEvent.click(more())
    expect(asked()).toEqual([ids.slice(0, 20), ids.slice(20, 40)])
    expect(cardTitles()).toEqual(titles(0, 40))
    expect(screen.getByRole('link', { name: 'Rzecz 20' })).toHaveFocus()

    fireEvent.click(more())
    expect(asked()[2]).toEqual(ids.slice(40))
    expect(cardTitles()).toHaveLength(45)
    expect(screen.getByText('Wyświetlono wszystkie: 45 ofert')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Załaduj więcej' })).not.toBeInTheDocument()
  })

  it('shows no footer when everything fits on one page', () => {
    const store = renderPage()
    deliverFavorites(store, ids.slice(0, 20))
    catalog.emit(many)

    expect(cardTitles()).toHaveLength(20)
    expect(screen.queryByText(/Wyświetlono/)).not.toBeInTheDocument()
  })

  it('opens the page number from the address, in requests of 20', () => {
    const store = renderPage({ path: '/favorites?page=2' })
    deliverFavorites(store, ids)
    catalog.emit(many)

    expect(asked()).toEqual([ids.slice(0, 20), ids.slice(20, 40)])
    expect(cardTitles()).toEqual(titles(0, 40))
  })

  it('fills the page with the next favorites when some listings were deleted', () => {
    const store = renderPage()
    deliverFavorites(store, ids)
    catalog.emit(many.slice(15))

    // 15 of the first 20 are gone: 15 more, never the whole list.
    expect(asked()).toEqual([ids.slice(0, 20), ids.slice(20, 35)])
    expect(cardTitles()).toEqual(titles(15, 35))
  })

  it('reads only the one listing that moves up after a removal', async () => {
    vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
    const store = renderPage()
    deliverFavorites(store, ids)
    catalog.emit(many)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ulubione: Rzecz 3' }))
    })

    expect(asked()).toEqual([ids.slice(0, 20), ['m20']])
    expect(cardTitles()).toEqual([...titles(0, 3), ...titles(4, 21)])
  })

  it('keeps the loaded listings when the next ones fail, and retries only those', () => {
    const store = renderPage()
    deliverFavorites(store, ids)
    catalog.emit(many)
    catalog.byIds.mockImplementationOnce((_ids, _onNext, onError) => {
      queueMicrotask(() => act(() => onError(new ListingError('Usługa jest chwilowo niedostępna.', 'unavailable'))))
      return () => {}
    })

    fireEvent.click(more())
    return vi.waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Usługa jest chwilowo niedostępna.')).then(() => {
      expect(cardTitles()).toEqual(titles(0, 20))
      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(asked()).toEqual([ids.slice(0, 20), ids.slice(20, 40), ids.slice(20, 40)])
      expect(cardTitles()).toEqual(titles(0, 40))
    })
  })

  it('shows a listing already known from another page at once', () => {
    const store = setupStore({ auth: alice })
    store.dispatch(listingUpserted(lamp))
    renderPage({ store })
    deliverFavorites(store, [lamp.id])

    expect(cardTitles()).toEqual([lamp.title])
  })

  it('stops listening to the favorites of the previous account and on leaving the page', () => {
    const store = renderPage()
    deliverFavorites(store, ids.slice(0, 2))
    catalog.emit(many)
    expect(catalog.listeners.size).toBe(1)

    deliverFavorites(store, ids.slice(5, 7))
    expect(catalog.listeners.size).toBe(1)
    expect(cardTitles()).toEqual(titles(5, 7))

    cleanup()
    expect(catalog.listeners.size).toBe(0)
  })

  describe('older than the live window', () => {
    const cursor = { id: 'm19', createdAt: { seconds: 1, nanoseconds: 0 } }

    it('asks for older ids only when they are needed, and shows their listings', async () => {
      const older = vi.spyOn(favoritesService, 'getOlderFavorites').mockResolvedValue({ ids: ids.slice(20) })
      const store = renderPage()
      deliverFavorites(store, ids.slice(0, 20), cursor)
      catalog.emit(many)
      expect(cardTitles()).toHaveLength(20)
      expect(older).not.toHaveBeenCalled()

      await act(async () => fireEvent.click(more()))
      expect(older).toHaveBeenCalledExactlyOnceWith('alice', cursor)
      expect(cardTitles()).toEqual(titles(0, 40))
      expect(screen.getByRole('link', { name: 'Rzecz 20' })).toHaveFocus()

      await act(async () => fireEvent.click(more()))
      expect(cardTitles()).toHaveLength(45)
      expect(screen.queryByRole('button', { name: 'Załaduj więcej' })).not.toBeInTheDocument()
    })

    it('finds them also when every listing in the window was deleted, without "no favorites" meanwhile', async () => {
      let answer: (page: favoritesService.FavoritesPage) => void = () => {}
      vi.spyOn(favoritesService, 'getOlderFavorites').mockReturnValue(new Promise((resolve) => (answer = resolve)))
      const store = renderPage()
      deliverFavorites(store, ids.slice(0, 20), cursor)
      catalog.emit(many.slice(20))
      expect(screen.queryByRole('heading', { name: FAVORITES_CONTENT.emptyTitle })).not.toBeInTheDocument()

      await act(async () => answer({ ids: ids.slice(20, 25) }))
      expect(cardTitles()).toEqual(titles(20, 25))
    })

    it('keeps the cards when older ids fail to load, and retries', async () => {
      const older = vi
        .spyOn(favoritesService, 'getOlderFavorites')
        .mockRejectedValueOnce(new ListingError('Usługa jest chwilowo niedostępna.', 'unavailable'))
        .mockResolvedValueOnce({ ids: ids.slice(20, 22) })
      const store = renderPage()
      deliverFavorites(store, ids.slice(0, 20), cursor)
      catalog.emit(many)

      await act(async () => fireEvent.click(more()))
      expect(screen.getByRole('alert')).toHaveTextContent('Usługa jest chwilowo niedostępna.')
      expect(cardTitles()).toHaveLength(20)
      expect(older).toHaveBeenCalledOnce()
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' })))
      expect(cardTitles()).toEqual(titles(0, 22))
    })
  })

  it('has one live listener under StrictMode', () => {
    const store = renderPage({ strict: true })
    deliverFavorites(store, [lamp.id])
    catalog.emit([lamp])

    expect(catalog.listeners.size).toBe(1)
    expect(cardTitles()).toEqual([lamp.title])
  })
})

// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import type { ReactNode } from 'react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { mockUsers } from '../data/mockUsers'
import { initialAuthState, type AuthState } from '../redux/slices/authSlice'
import { STALE_DATA_MESSAGE } from '../components/ui/StaleDataNotice'
import { initialListingsState, type ListingsState } from '../redux/slices/listingsSlice'
import {
  favoritesReceived,
  favoritesSubscriptionFailed,
  favoritesSubscriptionStarted,
} from '../redux/slices/favoritesSlice'
import { setupStore, type AppStore } from '../redux/store'
import { PRODUCT_DETAILS } from '../components/product-details/productDetailsContent'
import * as favoritesService from '../services/favoritesService'
import * as listingsService from '../services/listingsService'
import * as usersService from '../services/usersService'
import type { Listing } from '../types/listing'
import { fakeListingsListener } from '../test/fakeListingsListener'
import { ListingsListener } from '../test/ListingsListener'
import { toPublicUser } from '../utils/user'
import { returnState, type ReturnState } from '../utils/returnLocation'
import { ProductDetails } from './ProductDetails'

const loaded: ListingsState = {
  ...initialListingsState,
  status: 'succeeded',
  items: [...mockListings],
}

/** The live region right after the favorite button (the page has other status regions). */
const favoriteStatus = () => {
  const button = screen.getByRole('button', { name: /ulubionych/ })
  const status = button.nextElementSibling
  if (!(status instanceof HTMLElement) || status.getAttribute('role') !== 'status') throw new Error('no favorite status')
  return status
}

function LocationProbe() {
  const { pathname, search, state } = useLocation()
  return (
    <output data-testid="location" data-state={JSON.stringify(state ?? null)}>
      {pathname + search}
    </output>
  )
}

function renderDetails(
  id: string,
  {
    listings = loaded,
    state,
    extra,
    auth = initialAuthState,
  }: { listings?: ListingsState; state?: ReturnState; extra?: ReactNode; auth?: AuthState } = {},
): { store: AppStore } {
  const store = setupStore({ listings, auth })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[{ pathname: `/product/${id}`, state }]}>
        <Routes>
          <Route path="/product/:id" element={<ProductDetails />} />
          <Route path="*" element={<p>Inna strona</p>} />
        </Routes>
        <LocationProbe />
        {extra}
      </MemoryRouter>
    </Provider>,
  )
  return { store }
}

const location = () => screen.getByTestId('location').textContent
const coat = mockListings.find((l) => l.id === 'listing-1')!
const sold = mockListings.find((l) => l.id === 'listing-8')!
const anna = mockUsers.find((u) => u.id === coat.userId)!

beforeEach(() => {
  // Instant sellers (the real mock waits 300 ms); still only public data.
  vi.spyOn(usersService, 'getPublicUser').mockImplementation(async (id) => {
    const user = mockUsers.find((candidate) => candidate.id === id)
    return user ? toPublicUser(user) : null
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ProductDetails', () => {
  describe('an available listing', () => {
    it('shows every detail under one h1', async () => {
      renderDetails('listing-1')

      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveTextContent(coat.title)
      expect(screen.getByText('Moda · Kobiety')).toBeInTheDocument()
      expect(screen.getByText('239 zł')).toBeInTheDocument()
      expect(screen.getByText('Jak nowy')).toBeInTheDocument()
      expect(screen.getByText('Rozmiar M')).toBeInTheDocument()
      expect(screen.getByText('Dodano 16 listopada 2026')).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Opis' })).toHaveTextContent(coat.description)
      expect(await screen.findByText(anna.name)).toBeInTheDocument()
    })

    it('shows the gallery with every photo of the listing', () => {
      renderDetails('listing-1')

      const gallery = screen.getByRole('region', { name: 'Galeria zdjęć' })
      expect(within(gallery).getAllByRole('button', { name: /^Pokaż zdjęcie/ })).toHaveLength(
        coat.images.length,
      )
    })

    it('never shows the seller e-mail', async () => {
      renderDetails('listing-1')

      await screen.findByText(anna.name)
      expect(document.body).not.toHaveTextContent(anna.email)
    })

    it('sets the document title', () => {
      renderDetails('listing-1')

      expect(document.title).toBe(`${coat.title} – NÓW Marketplace`)
    })

    it('puts "Kup teraz" first, above contact and favorites', () => {
      renderDetails('listing-1')

      const actions = screen
        .getAllByRole('button')
        .map((button) => button.textContent ?? '')
        .filter((name) => /Kup teraz|Napisz do sprzedającego|ulubionych/.test(name))
      expect(actions).toEqual(['Kup teraz', 'Napisz do sprzedającego', 'Dodaj do ulubionych'])
    })

    it('announces that purchases are coming soon', () => {
      renderDetails('listing-1')

      fireEvent.click(screen.getByRole('button', { name: 'Kup teraz' }))

      expect(screen.getByText('Zakupy będą dostępne wkrótce.')).toBeInTheDocument()
    })

    it('offers contact with the seller', () => {
      renderDetails('listing-1')

      fireEvent.click(screen.getByRole('button', { name: 'Napisz do sprzedającego' }))

      expect(screen.getByText(/Wiadomości będą dostępne w kolejnej wersji NÓW/)).toBeInTheDocument()
    })
  })

  describe('favorites in Firestore (Issue #58)', () => {
    const alice: AuthState = {
      status: 'authenticated',
      user: { uid: 'alice', email: 'alice@example.com', displayName: 'Alice' },
      error: null,
      profileStatus: 'ready',
    }
    /** Alice signed in, her favorites listener already delivered `ids`. */
    function renderSignedIn(ids: string[] = []) {
      const result = renderDetails('listing-1', { auth: alice })
      act(() => {
        result.store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
        result.store.dispatch(favoritesReceived({ subscriptionId: 's1', ids, fromCache: false }))
      })
      return result
    }

    it('saves the favorite for the signed-in user and announces it', async () => {
      const add = vi.spyOn(favoritesService, 'addFavorite').mockResolvedValue()
      const { store } = renderSignedIn()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      })
      expect(add).toHaveBeenCalledWith('alice', 'listing-1')
      expect(store.getState().favorites.ids).toEqual(['listing-1'])
      expect(screen.getByRole('button', { name: 'Usuń z ulubionych' })).toHaveAttribute('aria-pressed', 'true')
      expect(favoriteStatus()).toHaveTextContent('Dodano do ulubionych.')
    })

    it('removes a saved favorite', async () => {
      const remove = vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
      const { store } = renderSignedIn(['listing-1'])

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Usuń z ulubionych' }))
      })
      expect(remove).toHaveBeenCalledWith('alice', 'listing-1')
      expect(store.getState().favorites.ids).toEqual([])
    })

    it('rolls back and shows a Polish message (no raw Firebase text) when saving fails; a click retries', async () => {
      const add = vi
        .spyOn(favoritesService, 'addFavorite')
        .mockRejectedValueOnce(Object.assign(new Error('Firebase: raw unavailable'), { code: 'unavailable' }))
      const { store } = renderSignedIn()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      })
      expect(store.getState().favorites.ids).toEqual([])
      const button = screen.getByRole('button', { name: 'Dodaj do ulubionych' })
      expect(button).toHaveAttribute('aria-pressed', 'false')
      expect(favoriteStatus()).toHaveTextContent(PRODUCT_DETAILS.favoriteFailed)
      expect(favoriteStatus()).not.toHaveTextContent('Firebase')

      add.mockResolvedValue()
      await act(async () => {
        fireEvent.click(button)
      })
      expect(store.getState().favorites.ids).toEqual(['listing-1'])
      expect(favoriteStatus()).toHaveTextContent('Dodano do ulubionych.')
    })

    it('ignores quick repeated clicks while saving', async () => {
      let finish = () => {}
      const add = vi.spyOn(favoritesService, 'addFavorite').mockImplementation(
        () => new Promise<void>((resolve) => { finish = resolve }),
      )
      const remove = vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
      renderSignedIn()

      fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      const busy = screen.getByRole('button', { name: 'Usuń z ulubionych' })
      expect(busy).toHaveAttribute('aria-busy', 'true')
      fireEvent.click(busy)
      fireEvent.click(busy)
      await act(async () => {
        finish()
      })
      expect(add).toHaveBeenCalledTimes(1)
      expect(remove).not.toHaveBeenCalled()
    })

    it('offers a retry when the favorites could not be loaded', () => {
      const { store } = renderSignedIn()
      act(() => {
        store.dispatch(favoritesSubscriptionFailed({ subscriptionId: 's1', error: 'Brak uprawnień.' }))
      })
      expect(favoriteStatus()).toHaveTextContent(PRODUCT_DETAILS.favoritesUnavailable)

      const before = store.getState().favorites.retryCount
      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(store.getState().favorites.retryCount).toBe(before + 1)
    })

    it('sends a guest to LOGIN with this page to come back to, saving nothing (D2)', () => {
      const add = vi.spyOn(favoritesService, 'addFavorite')
      const { store } = renderDetails('listing-1', {
        auth: { ...initialAuthState, status: 'unauthenticated' },
      })

      fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      expect(location()).toBe('/auth/login')
      expect(add).not.toHaveBeenCalled()
      expect(store.getState().favorites.ids).toEqual([])
      expect(JSON.parse(screen.getByTestId('location').dataset.state ?? 'null')).toEqual(returnState({ pathname: '/product/listing-1', search: '' }))
    })

    it('does nothing while the session is still being checked', () => {
      const add = vi.spyOn(favoritesService, 'addFavorite')
      renderDetails('listing-1', { auth: { ...initialAuthState, status: 'checking' } })

      fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      expect(location()).toBe('/product/listing-1')
      expect(add).not.toHaveBeenCalled()
    })
  })

  describe('moving to another listing on the same page', () => {
    it('starts fresh: no announcements or notes carried over', async () => {
      vi.spyOn(favoritesService, 'addFavorite').mockResolvedValue()
      const { store } = renderDetails('listing-1', {
        extra: <Link to="/product/listing-5">Następna oferta</Link>,
        auth: { status: 'authenticated', user: { uid: 'alice', email: 'a@example.com', displayName: 'A' }, error: null, profileStatus: 'ready' },
      })
      act(() => {
        store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
        store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: [], fromCache: false }))
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      })
      fireEvent.click(screen.getByRole('button', { name: 'Napisz do sprzedającego' }))
      expect(screen.getByText('Dodano do ulubionych.')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('link', { name: 'Następna oferta' }))

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Kurtka jeansowa vintage')
      expect(screen.queryByText('Dodano do ulubionych.')).not.toBeInTheDocument()
      expect(screen.queryByText(/Wiadomości będą dostępne/)).not.toBeInTheDocument()
    })
  })

  describe('a sold listing', () => {
    it('is marked as sold, cannot be bought and offers no contact', () => {
      renderDetails(sold.id)

      expect(screen.getByText('Sprzedane')).toBeInTheDocument()
      expect(screen.getByText('Ta oferta została już sprzedana.')).toBeInTheDocument()
      const buy = screen.getByRole('button', { name: 'Kup teraz' })
      expect(buy).toBeDisabled()
      expect(buy).toHaveAccessibleDescription('Ta oferta została już sprzedana.')
      expect(
        screen.queryByRole('button', { name: 'Napisz do sprzedającego' }),
      ).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Dodaj do ulubionych' })).toBeInTheDocument()
    })
  })

  describe('navigation', () => {
    it('returns to the exact results the user came from', () => {
      const from = '/marketplace?query=p&category=fashion&sortBy=price-asc&page=2'
      renderDetails('listing-1', {
        state: returnState({ pathname: '/marketplace', search: from.slice('/marketplace'.length) }),
      })

      fireEvent.click(screen.getByRole('link', { name: 'Wróć do wyników' }))

      expect(location()).toBe(from)
    })

    it('says "Wróć" when the user came from HOME', () => {
      renderDetails('listing-1', { state: returnState({ pathname: '/', search: '' }) })

      expect(screen.getByRole('link', { name: 'Wróć' })).toHaveAttribute('href', '/')
    })

    it('falls back to the marketplace without state (direct link)', () => {
      renderDetails('listing-1')

      expect(screen.getByRole('link', { name: 'Wróć do wyników' })).toHaveAttribute(
        'href',
        '/marketplace',
      )
    })

    it('has a breadcrumb with the category and the current listing', () => {
      renderDetails('listing-1')

      const trail = screen.getByRole('navigation', { name: 'Ścieżka' })
      expect(within(trail).getByRole('link', { name: 'Marketplace' })).toHaveAttribute(
        'href',
        '/marketplace',
      )
      expect(within(trail).getByRole('link', { name: 'Kobiety' })).toHaveAttribute(
        'href',
        '/marketplace?category=fashion&subcategory=women',
      )
      expect(within(trail).getByText(coat.title)).toHaveAttribute('aria-current', 'page')
    })
  })

  describe('request states', () => {
    it('shows a skeleton while the listings load', () => {
      renderDetails('listing-1', { listings: initialListingsState })

      // (the LocationProbe <output> is a status too, so match the announcement by its text)
      expect(screen.getByText('Ładowanie ogłoszenia…')).toHaveAttribute('role', 'status')
      expect(screen.queryByRole('heading', { name: 'Nie znaleziono ogłoszenia' })).not.toBeInTheDocument()
    })

    it('shows the listing from the first snapshot on a direct visit, without another read', () => {
      const listener = fakeListingsListener()
      const read = vi.spyOn(listingsService, 'getListing')
      renderDetails('listing-5', { listings: initialListingsState, extra: <ListingsListener /> })
      expect(screen.queryByRole('heading', { name: 'Nie znaleziono ogłoszenia' })).toBeNull()

      listener.emit(mockListings)

      expect(
        screen.getByRole('heading', { level: 1, name: 'Kurtka jeansowa vintage' }),
      ).toBeInTheDocument()
      expect(read).not.toHaveBeenCalled()
    })

    it('updates the open listing when it changes elsewhere', () => {
      const listener = fakeListingsListener()
      renderDetails('listing-1', { listings: initialListingsState, extra: <ListingsListener /> })
      listener.emit(mockListings)

      listener.emit(mockListings.map((l) => (l.id === coat.id ? { ...l, title: 'Nowy tytuł' } : l)))

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nowy tytuł')
    })

    it('says "Nie znaleziono" when the open listing is deleted elsewhere', () => {
      const listener = fakeListingsListener()
      renderDetails('listing-1', { listings: initialListingsState, extra: <ListingsListener /> })
      listener.emit(mockListings)

      listener.emit(mockListings.filter((l) => l.id !== coat.id))

      expect(
        screen.getByRole('heading', { level: 1, name: 'Nie znaleziono ogłoszenia' }),
      ).toBeInTheDocument()
    })

    it('says that a listing shown from the cache may be out of date', () => {
      renderDetails('listing-1', { listings: { ...loaded, isFromCache: true } })

      expect(screen.getByText(STALE_DATA_MESSAGE)).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(coat.title)
    })

    it('shows the error and retries', () => {
      const listener = fakeListingsListener()
      renderDetails('listing-1', { listings: initialListingsState, extra: <ListingsListener /> })
      listener.fail()

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Usługa jest chwilowo niedostępna. Spróbuj ponownie.',
      )
      // A failed request is not a missing listing: the page heading must not say so.
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        'Nie udało się wczytać ogłoszenia',
      )
      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(listener.spy).toHaveBeenCalledTimes(2)
      listener.emit(mockListings)

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(coat.title)
    })

    it('explains an unknown listing and links to the marketplace', () => {
      const read = vi.spyOn(listingsService, 'getListing')

      renderDetails('listing-404')

      expect(
        screen.getByRole('heading', { level: 1, name: 'Nie znaleziono ogłoszenia' }),
      ).toBeInTheDocument()
      // The server snapshot already answered: no extra read of the document.
      expect(read).not.toHaveBeenCalled()
      expect(screen.getByRole('link', { name: 'Przejdź do Marketplace' })).toHaveAttribute(
        'href',
        '/marketplace',
      )
    })

    it('shows the listing even when its seller is missing', async () => {
      vi.mocked(usersService.getPublicUser).mockResolvedValue(null)
      renderDetails('listing-1')

      expect(await screen.findByText('Sprzedający niedostępny.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(coat.title)
    })
  })

  describe('owner actions (Issue #40)', () => {
    const ownListing: Listing = {
      ...coat,
      id: 'fs-own-1',
      userId: 'uid-owner',
      images: coat.images,
    }
    const withOwnListing: ListingsState = {
      ...loaded,
      items: [...mockListings, ownListing],
    }
    const signedInAs = (uid: string): AuthState => ({
      status: 'authenticated',
      user: { uid, email: `${uid}@example.com`, displayName: 'Anna' },
      error: null,
      profileStatus: 'ready',
    })

    it('shows the owner card instead of buying, contact and favorites', () => {
      renderDetails(ownListing.id, { listings: withOwnListing, auth: signedInAs('uid-owner') })

      expect(screen.getByRole('region', { name: 'To Twoje ogłoszenie' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Edytuj ogłoszenie' })).toHaveAttribute(
        'href',
        '/listing/fs-own-1/edit',
      )
      expect(screen.getByRole('button', { name: 'Oznacz jako sprzedane' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Usuń ogłoszenie' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Kup teraz' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Napisz do sprzedającego' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Dodaj do ulubionych' })).not.toBeInTheDocument()
    })

    it('keeps the "Sprzedane" label in the gallery for the owner', () => {
      renderDetails(ownListing.id, {
        listings: { ...loaded, items: [...mockListings, { ...ownListing, isSold: true }] },
        auth: signedInAs('uid-owner'),
      })

      expect(screen.getByText('Sprzedane')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Przywróć do sprzedaży' })).toBeInTheDocument()
    })

    it.each([
      ['a guest', initialAuthState],
      ['another user', signedInAs('uid-someone-else')],
    ])('shows %s the buyer actions and no owner actions', (_who, auth) => {
      renderDetails(ownListing.id, { listings: withOwnListing, auth })

      expect(screen.getByRole('button', { name: 'Kup teraz' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Dodaj do ulubionych' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'To Twoje ogłoszenie' })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Edytuj ogłoszenie' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Usuń ogłoszenie' })).not.toBeInTheDocument()
    })

  })

  describe('a failed direct read (only the cache answered)', () => {
    it('shows the error with a retry instead of "Nie znaleziono"', async () => {
      const spy = vi
        .spyOn(listingsService, 'getListing')
        .mockRejectedValueOnce(new Error('Brak połączenia z bazą ogłoszeń.'))
        .mockResolvedValueOnce(null)

      renderDetails('fs-unknown', { listings: { ...loaded, isFromCache: true } })

      expect(await screen.findByRole('alert')).toHaveTextContent('Brak połączenia z bazą ogłoszeń.')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        'Nie udało się wczytać ogłoszenia',
      )

      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Nie znaleziono ogłoszenia' }),
      ).toBeInTheDocument()
      expect(spy).toHaveBeenCalledTimes(2)
    })
  })
})

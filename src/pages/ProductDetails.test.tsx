// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import type { ReactNode } from 'react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { mockUsers } from '../data/mockUsers'
import { initialAuthState, type AuthState } from '../redux/slices/authSlice'
import { STALE_DATA_MESSAGE } from '../components/ui/StaleDataNotice'
import { initialListingsState, type ListingsState } from '../redux/slices/listingsSlice'
import { setupStore, type AppStore } from '../redux/store'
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

function LocationProbe() {
  const { pathname, search } = useLocation()
  return <output data-testid="location">{pathname + search}</output>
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

  describe('favorites (session store)', () => {
    it('adds and removes the listing', () => {
      const { store } = renderDetails('listing-1')

      fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
      expect(store.getState().favorites.ids).toEqual(['listing-1'])
      expect(screen.getByRole('button', { name: 'Usuń z ulubionych' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )

      fireEvent.click(screen.getByRole('button', { name: 'Usuń z ulubionych' }))
      expect(store.getState().favorites.ids).toEqual([])
    })
  })

  describe('moving to another listing on the same page', () => {
    it('starts fresh: no announcements or notes carried over', () => {
      renderDetails('listing-1', { extra: <Link to="/product/listing-5">Następna oferta</Link> })

      fireEvent.click(screen.getByRole('button', { name: 'Dodaj do ulubionych' }))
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

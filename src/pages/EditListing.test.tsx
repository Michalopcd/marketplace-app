// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import type { AuthState } from '../redux/slices/authSlice'
import { initialListingsState, type ListingsState } from '../redux/slices/listingsSlice'
import { setupStore } from '../redux/store'
import * as firebaseModule from '../services/firebase'
import * as listingsService from '../services/listingsService'
import { LocationProbe } from '../test/LocationProbe'
import type { Listing, ListingImage } from '../types/listing'
import { EditListing } from './EditListing'

vi.mock('../services/listingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/listingsService')>()
  return {
    ...actual,
    updateListing: vi.fn(),
    setListingSold: vi.fn(),
    getListing: vi.fn(),
  }
})

const mockedUpdate = vi.mocked(listingsService.updateListing)
const mockedSetSold = vi.mocked(listingsService.setListingSold)
const mockedGetListing = vi.mocked(listingsService.getListing)

function image(id: string): ListingImage {
  return {
    id,
    path: `users/uid-owner/listings/fs-1/${id}.webp`,
    thumbPath: `users/uid-owner/listings/fs-1/${id}_thumb.webp`,
    url: `http://127.0.0.1:9199/${id}.webp`,
    thumbUrl: `http://127.0.0.1:9199/${id}_thumb.webp`,
    width: 1200,
    height: 900,
  }
}

const LISTING: Listing = {
  id: 'fs-1',
  userId: 'uid-owner',
  title: 'Wełniany płaszcz oversize',
  description: 'Płaszcz z wełny z domieszką kaszmiru, noszony jeden sezon.',
  price: 349,
  category: 'fashion',
  subcategory: 'women',
  size: 'M',
  condition: 'like-new',
  images: [image('img-a'), image('img-b')],
  isSold: false,
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
}

const signedInAs = (uid: string): AuthState => ({
  status: 'authenticated',
  user: { uid, email: `${uid}@example.com`, displayName: 'Anna' },
  error: null,
  profileStatus: 'ready',
})

function withListing(listing: Listing | null): ListingsState {
  return {
    ...initialListingsState,
    status: 'succeeded',
    items: [...mockListings],
    firestoreListings: listing ? { [listing.id]: listing } : {},
  }
}

function renderEdit(
  id = 'fs-1',
  { listings = withListing(LISTING), auth = signedInAs('uid-owner') }: { listings?: ListingsState; auth?: AuthState } = {},
) {
  const store = setupStore({ listings, auth })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/listing/${id}/edit`]}>
        <Routes>
          <Route path="/listing/:id/edit" element={<EditListing />} />
          <Route path="*" element={<p>Inna strona</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  )
  return { store }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

const notFound = () => screen.queryByRole('heading', { level: 1, name: 'Nie znaleziono ogłoszenia' })

describe('EditListing', () => {
  describe('for the owner', () => {
    it('fills the form with the listing and its photos', () => {
      renderEdit()

      expect(screen.getByRole('heading', { level: 1, name: 'Edytuj ogłoszenie' })).toBeInTheDocument()
      expect(document.title).toBe('Edytuj ogłoszenie – NÓW Marketplace')
      expect(screen.getByLabelText('Tytuł')).toHaveValue(LISTING.title)
      expect(screen.getByLabelText('Opis')).toHaveValue(LISTING.description)
      expect(screen.getByLabelText('Cena (PLN)')).toHaveValue('349')
      expect(screen.getByLabelText('Kategoria')).toHaveValue('fashion')
      expect(screen.getByLabelText('Podkategoria')).toHaveValue('women')
      expect(screen.getByLabelText(/^Rozmiar/)).toHaveValue('M')
      expect(screen.getByLabelText('Stan')).toHaveValue('like-new')
      expect(screen.getAllByRole('img').map((img) => img.getAttribute('src'))).toEqual([
        LISTING.images[0].thumbUrl,
        LISTING.images[1].thumbUrl,
      ])
      expect(screen.getByRole('link', { name: 'Wróć do ogłoszenia' })).toHaveAttribute('href', '/product/fs-1')
      expect(screen.getByRole('link', { name: 'Anuluj' })).toHaveAttribute('href', '/product/fs-1')
    })

    it('writes a price with grosze the way the form expects it', () => {
      renderEdit('fs-1', { listings: withListing({ ...LISTING, price: 49.9 }) })

      expect(screen.getByLabelText('Cena (PLN)')).toHaveValue('49,90')
    })

    it('offers the status and delete cards next to the form', () => {
      renderEdit()

      const status = screen.getByRole('region', { name: 'Status' })
      expect(within(status).getByRole('status')).toHaveTextContent('Na sprzedaż od 10 grudnia 2026.')
      expect(within(status).getByRole('button', { name: 'Oznacz jako sprzedane' })).toBeInTheDocument()

      const removal = screen.getByRole('region', { name: 'Usuwanie' })
      expect(within(removal).getByRole('button', { name: 'Usuń ogłoszenie' })).toBeInTheDocument()
    })

    it('saves the changes with the photos in the form order, then opens the listing', async () => {
      mockedUpdate.mockResolvedValueOnce({ ...LISTING, title: 'Płaszcz wełniany, zieleń' })
      renderEdit()

      fireEvent.input(screen.getByLabelText('Tytuł'), { target: { value: 'Płaszcz wełniany, zieleń' } })
      // The second photo becomes the main one.
      fireEvent.click(screen.getByRole('button', { name: 'Przesuń w górę: zdjęcie 2' }))

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }))
      })

      await waitFor(() => expect(mockedUpdate).toHaveBeenCalledTimes(1))
      const [id, input, changes] = mockedUpdate.mock.calls[0]
      expect(id).toBe('fs-1')
      expect(input).toEqual({
        title: 'Płaszcz wełniany, zieleń',
        description: LISTING.description,
        price: 349,
        category: 'fashion',
        condition: 'like-new',
        subcategory: 'women',
        size: 'M',
      })
      expect(input).not.toHaveProperty('createdAt')
      expect(input).not.toHaveProperty('userId')
      expect(changes).toEqual({
        kept: [LISTING.images[1], LISTING.images[0]],
        added: [],
        removed: [],
        order: [
          { kind: 'kept', id: 'img-b' },
          { kind: 'kept', id: 'img-a' },
        ],
      })
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/product/fs-1'))
    })

    it('sends a removed photo as removed', async () => {
      mockedUpdate.mockResolvedValueOnce(LISTING)
      renderEdit()

      fireEvent.click(screen.getByRole('button', { name: 'Usuń: zdjęcie 2' }))
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }))
      })

      await waitFor(() => expect(mockedUpdate).toHaveBeenCalledTimes(1))
      const changes = mockedUpdate.mock.calls[0][2]
      expect(changes.kept).toEqual([LISTING.images[0]])
      expect(changes.removed).toEqual([LISTING.images[1]])
    })

    it('keeps the edits in the form after a failed save and explains nothing changed', async () => {
      mockedUpdate.mockRejectedValueOnce(new Error('Brak połączenia z internetem.'))
      renderEdit()

      fireEvent.input(screen.getByLabelText('Tytuł'), { target: { value: 'Nowy tytuł płaszcza' } })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }))
      })

      expect(await screen.findByText(/Nie udało się zapisać zmian\./)).toHaveTextContent(
        'Nie udało się zapisać zmian. Ogłoszenie ma wcześniejszą wersję. Twoje zmiany są nadal w formularzu. Brak połączenia z internetem.',
      )
      expect(screen.getByLabelText('Tytuł')).toHaveValue('Nowy tytuł płaszcza')
      expect(screen.getByTestId('location')).toHaveTextContent('/listing/fs-1/edit')
    })

    it('shows the save progress while saving', async () => {
      let finish!: (listing: Listing) => void
      mockedUpdate.mockImplementationOnce(async (_id, _input, _changes, onProgress) => {
        onProgress?.(40)
        return new Promise<Listing>((resolve) => { finish = resolve })
      })
      renderEdit()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }))
      })

      const bar = await screen.findByRole('progressbar', { name: 'Postęp zapisywania' })
      expect(bar).toHaveAttribute('aria-valuenow', '40')

      await act(async () => {
        finish(LISTING)
      })
    })

    it('locks the status and delete buttons until the save ends', async () => {
      let finish!: (listing: Listing) => void
      mockedUpdate.mockImplementationOnce(
        () => new Promise<Listing>((resolve) => { finish = resolve }),
      )
      renderEdit()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }))
      })

      const status = screen.getByRole('region', { name: 'Status' })
      const removal = screen.getByRole('region', { name: 'Usuwanie' })
      expect(within(status).getByRole('button', { name: 'Oznacz jako sprzedane' })).toBeDisabled()
      expect(within(removal).getByRole('button', { name: 'Usuń ogłoszenie' })).toBeDisabled()

      await act(async () => {
        finish(LISTING)
      })
    })

    it('unlocks them again after a failed save', async () => {
      mockedUpdate.mockRejectedValueOnce(new Error('Brak połączenia z internetem.'))
      renderEdit()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }))
      })

      await screen.findByText(/Nie udało się zapisać zmian./)
      expect(screen.getByRole('button', { name: 'Oznacz jako sprzedane' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Usuń ogłoszenie' })).toBeEnabled()
    })

    it('keeps typed changes when the status is changed on this page', async () => {
      mockedSetSold.mockResolvedValueOnce(undefined)
      renderEdit()

      fireEvent.input(screen.getByLabelText('Tytuł'), { target: { value: 'Tytuł w trakcie edycji' } })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Oznacz jako sprzedane' }))
      })

      expect(mockedSetSold).toHaveBeenCalledWith('fs-1', true)
      expect(within(screen.getByRole('region', { name: 'Status' })).getByRole('status')).toHaveTextContent(
        'Oznaczone jako sprzedane.',
      )
      expect(screen.getByLabelText('Tytuł')).toHaveValue('Tytuł w trakcie edycji')
    })
  })

  describe('"Nie znaleziono" for everyone else (P4)', () => {
    it('for another user', () => {
      renderEdit('fs-1', { auth: signedInAs('uid-someone-else') })

      expect(notFound()).toBeInTheDocument()
      expect(screen.queryByLabelText('Tytuł')).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Wróć do ogłoszenia' })).not.toBeInTheDocument()
    })

    it('for a sample listing, even when the ids match', () => {
      const sample = mockListings[0]
      renderEdit(sample.id, { auth: signedInAs(sample.userId) })

      expect(notFound()).toBeInTheDocument()
    })

    it('for a listing that does not exist', async () => {
      vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
      mockedGetListing.mockResolvedValueOnce(null)
      renderEdit('fs-missing', { listings: withListing(null) })

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Nie znaleziono ogłoszenia' }),
      ).toBeInTheDocument()
    })
  })

  it('shows a read error with a retry, not "Nie znaleziono"', async () => {
    vi.spyOn(firebaseModule, 'isFirestoreAvailable').mockReturnValue(true)
    mockedGetListing
      .mockRejectedValueOnce(new Error('Brak połączenia z bazą ogłoszeń.'))
      .mockResolvedValueOnce(LISTING)
    renderEdit('fs-1', { listings: withListing(null) })

    expect(await screen.findByRole('alert')).toHaveTextContent('Brak połączenia z bazą ogłoszeń.')
    expect(notFound()).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))

    expect(await screen.findByLabelText('Tytuł')).toHaveValue(LISTING.title)
  })
})

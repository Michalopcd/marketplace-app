// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initialListingsState, listingUpserted, selectFirestoreListing } from '../../redux/slices/listingsSlice'
import { setupStore } from '../../redux/store'
import { deleteListing, setListingSold } from '../../services/listingsService'
import { LocationProbe } from '../../test/LocationProbe'
import type { Listing } from '../../types/listing'
import { useAppSelector } from '../../redux/hooks'
import { OwnerActions } from './OwnerActions'

vi.mock('../../services/listingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/listingsService')>()
  return { ...actual, setListingSold: vi.fn(), deleteListing: vi.fn() }
})

const mockedSetSold = vi.mocked(setListingSold)
const mockedDelete = vi.mocked(deleteListing)

const LISTING: Listing = {
  id: 'fs-1',
  userId: 'uid-1',
  title: 'Wełniany płaszcz oversize',
  description: 'Płaszcz z wełny, noszony jeden sezon.',
  price: 349,
  category: 'other',
  condition: 'like-new',
  images: [],
  isSold: false,
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
}

afterEach(() => {
  vi.resetAllMocks()
})

/** Reads the listing from the store, like PRODUCT DETAILS does. */
function FromStore() {
  const listing = useAppSelector((state) => selectFirestoreListing(state, 'fs-1'))
  return listing ? <OwnerActions listing={listing} /> : <p>Brak ogłoszenia</p>
}

function renderActions(listing: Listing = LISTING) {
  const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded' } })
  store.dispatch(listingUpserted(listing))

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/product/fs-1']}>
        <Routes>
          <Route path="/product/:id" element={<FromStore />} />
          <Route path="*" element={<p>Inna strona</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  )

  return { store }
}

const card = () => screen.getByRole('region', { name: 'To Twoje ogłoszenie' })

describe('OwnerActions', () => {
  it('offers edit, mark as sold and delete for an available listing, edit first', () => {
    renderActions()

    const actions = Array.from(card().querySelectorAll('a, button'))
    expect(actions.map((a) => a.textContent)).toEqual([
      'Edytuj ogłoszenie',
      'Oznacz jako sprzedane',
      'Usuń ogłoszenie',
    ])
    expect(within(card()).getByRole('link', { name: 'Edytuj ogłoszenie' })).toHaveAttribute(
      'href',
      '/listing/fs-1/edit',
    )
    expect(within(card()).getByRole('status')).toHaveTextContent(
      'Kupujący widzą tu przyciski „Kup teraz” i „Napisz do sprzedającego”.',
    )
  })

  it('puts "Przywróć do sprzedaży" first for a sold listing', () => {
    renderActions({ ...LISTING, isSold: true })

    const actions = Array.from(card().querySelectorAll('a, button'))
    expect(actions.map((a) => a.textContent)).toEqual([
      'Przywróć do sprzedaży',
      'Edytuj ogłoszenie',
      'Usuń ogłoszenie',
    ])
    expect(within(card()).getByRole('status')).toHaveTextContent(/Oznaczone jako sprzedane/)
  })

  it('marks the listing as sold, announces it and keeps focus on the toggle', async () => {
    mockedSetSold.mockResolvedValueOnce(undefined)
    const { store } = renderActions()

    const toggle = screen.getByRole('button', { name: 'Oznacz jako sprzedane' })
    toggle.focus()
    await act(async () => {
      fireEvent.click(toggle)
    })

    expect(mockedSetSold).toHaveBeenCalledWith('fs-1', true)
    expect(selectFirestoreListing(store.getState(), 'fs-1')?.isSold).toBe(true)
    expect(within(card()).getByRole('status')).toHaveTextContent(/Oznaczone jako sprzedane/)
    expect(screen.getByRole('button', { name: 'Przywróć do sprzedaży' })).toHaveFocus()
  })

  it('brings a sold listing back on sale', async () => {
    mockedSetSold.mockResolvedValueOnce(undefined)
    const { store } = renderActions({ ...LISTING, isSold: true })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Przywróć do sprzedaży' }))
    })

    expect(mockedSetSold).toHaveBeenCalledWith('fs-1', false)
    expect(selectFirestoreListing(store.getState(), 'fs-1')?.isSold).toBe(false)
    expect(screen.getByRole('button', { name: 'Oznacz jako sprzedane' })).toHaveFocus()
  })

  it('shows a status error next to the button and keeps the old status', async () => {
    mockedSetSold.mockRejectedValueOnce(new Error('Nie masz uprawnień do tej operacji.'))
    const { store } = renderActions()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Oznacz jako sprzedane' }))
    })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nie udało się zmienić statusu ogłoszenia. Nie masz uprawnień do tej operacji.',
    )
    const toggle = screen.getByRole('button', { name: 'Oznacz jako sprzedane' })
    expect(toggle).toHaveAccessibleDescription(/Nie masz uprawnień/)
    expect(toggle).toHaveFocus()
    expect(selectFirestoreListing(store.getState(), 'fs-1')?.isSold).toBe(false)
  })

  it('goes to "Moje konto" after the deletion, replacing the listing page', async () => {
    mockedDelete.mockResolvedValueOnce(undefined)
    renderActions()

    fireEvent.click(screen.getByRole('button', { name: 'Usuń ogłoszenie' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Usuń na stałe' }))
    })

    expect(screen.getByTestId('location')).toHaveTextContent('/profile')
    expect(screen.getByText('Inna strona')).toBeInTheDocument()
  })
})

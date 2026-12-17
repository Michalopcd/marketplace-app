// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../../data/mockListings'
import * as listingsService from '../../services/listingsService'
import { signedIn } from '../../test/authTestUtils'
import { renderWithProviders } from '../../test/renderWithProviders'
import type { Listing } from '../../types/listing'
import { MyListingsSection } from './MyListingsSection'

const listing = (id: string, title: string, isSold = false): Listing => ({
  ...mockListings[0],
  id,
  title,
  userId: 'uid-1',
  isSold,
  createdAt: `2026-12-0${id.length}T00:00:00.000Z`,
})

/** A fake user listener: `push` delivers a snapshot like Firestore would. */
function listen(initial: Listing[]) {
  let deliver: listingsService.ListingsSnapshotHandler = () => {}
  vi.spyOn(listingsService, 'subscribeToUserListings').mockImplementation((_uid, next) => {
    deliver = next
    next({ listings: initial, fromCache: false })
    return () => {}
  })
  return (listings: Listing[]) => act(() => deliver({ listings, fromCache: false }))
}

const section = () => screen.getByRole('region', { name: 'Moje ogłoszenia' })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('MyListingsSection (Issue #57)', () => {
  it('shows "Edytuj" and the sold toggle under every active listing, named after it', () => {
    listen([listing('a', 'Lampa'), listing('bb', 'Rower')])
    renderWithProviders(<MyListingsSection uid="uid-1" />, { preloadedState: { auth: signedIn } })

    const items = within(section()).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    const lamp = items.find((item) => within(item).queryByRole('link', { name: /^Lampa$/ }))
    if (!lamp) throw new Error('no lamp card')
    expect(within(lamp).getByRole('link', { name: 'Edytuj ogłoszenie: Lampa' })).toHaveAttribute('href', '/listing/a/edit')
    expect(within(lamp).getByRole('button', { name: 'Oznacz jako sprzedane: Lampa' })).toBeInTheDocument()
  })

  it('marks a listing sold with the Sprint 4 service; the live list moves it to "Sprzedane"', async () => {
    const push = listen([listing('a', 'Lampa')])
    const setSold = vi.spyOn(listingsService, 'setListingSold').mockResolvedValue()
    renderWithProviders(<MyListingsSection uid="uid-1" />, { preloadedState: { auth: signedIn } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Oznacz jako sprzedane: Lampa' }))
    })
    expect(setSold).toHaveBeenCalledWith('a', true)

    push([listing('a', 'Lampa', true)])
    expect(within(section()).queryByRole('link', { name: /^Lampa$/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sprzedane (1)' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sprzedane (1)' }))
    expect(screen.getByRole('button', { name: 'Przywróć do sprzedaży: Lampa' })).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Przywróć do sprzedaży: Lampa' }))
    })
    expect(setSold).toHaveBeenLastCalledWith('a', false)
    push([listing('a', 'Lampa')])
    expect(screen.getByRole('button', { name: 'Aktywne (1)' })).toBeInTheDocument()
    expect(screen.getByText('Nic jeszcze nie sprzedałeś')).toBeInTheDocument()
  })

  it('keeps keyboard focus in the section when the card moves to the other group', async () => {
    const push = listen([listing('a', 'Lampa'), listing('bb', 'Rower')])
    vi.spyOn(listingsService, 'setListingSold').mockResolvedValue()
    renderWithProviders(<MyListingsSection uid="uid-1" />, { preloadedState: { auth: signedIn } })

    const toggle = screen.getByRole('button', { name: 'Oznacz jako sprzedane: Lampa' })
    toggle.focus()
    await act(async () => {
      fireEvent.click(toggle)
    })
    push([listing('a', 'Lampa', true), listing('bb', 'Rower')])

    expect(toggle).not.toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Aktywne (1)' }))
  })

  it('shows the error under the card when the status cannot be changed', async () => {
    listen([listing('a', 'Lampa')])
    vi.spyOn(listingsService, 'setListingSold').mockRejectedValue(new Error('Brak uprawnień.'))
    renderWithProviders(<MyListingsSection uid="uid-1" />, { preloadedState: { auth: signedIn } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Oznacz jako sprzedane: Lampa' }))
    })

    expect(within(section()).getByRole('alert')).toBeInTheDocument()
  })

  it('puts compact text actions in one row under the card (mockup), with a 44 px target', () => {
    listen([listing('a', 'Lampa')])
    renderWithProviders(<MyListingsSection uid="uid-1" />, { preloadedState: { auth: signedIn } })

    const toggle = screen.getByRole('button', { name: 'Oznacz jako sprzedane: Lampa' })
    const edit = screen.getByRole('link', { name: 'Edytuj ogłoszenie: Lampa' })
    // Text style, not the outlined full-width button of PRODUCT DETAILS.
    expect(toggle).not.toHaveClass('w-full')
    expect(toggle).not.toHaveClass('rounded-lg')
    expect(toggle).toHaveClass('min-h-11')
    expect(toggle.querySelector('svg')).toBeNull()
    // Both in one wrapping row.
    const row = edit.parentElement
    expect(row).toHaveClass('flex', 'flex-wrap')
    expect(row?.contains(toggle)).toBe(true)
  })

  it('uses 2 columns on phones, 3 from 768 px and 4 from 1024 px', () => {
    listen([listing('a', 'Lampa')])
    renderWithProviders(<MyListingsSection uid="uid-1" />, { preloadedState: { auth: signedIn } })

    const grid = within(section()).getByRole('list')
    expect(grid).toHaveClass('grid-cols-2', 'md:grid-cols-3', 'lg:grid-cols-4')
  })
})

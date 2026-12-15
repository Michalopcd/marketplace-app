// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initialListingsState, listingUpserted, selectFirestoreListing } from '../../redux/slices/listingsSlice'
import { setupStore } from '../../redux/store'
import { deleteListing, ListingPartiallyDeletedError } from '../../services/listingsService'
import type { Listing } from '../../types/listing'
import { DeleteListingDialog } from './DeleteListingDialog'

vi.mock('../../services/listingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/listingsService')>()
  return { ...actual, deleteListing: vi.fn() }
})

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

function renderDialog(onDeleted = vi.fn()) {
  const store = setupStore({ listings: { ...initialListingsState, status: 'succeeded' } })
  store.dispatch(listingUpserted(LISTING))

  render(
    <Provider store={store}>
      <DeleteListingDialog listing={LISTING} onDeleted={onDeleted} />
    </Provider>,
  )

  return { store, onDeleted }
}

const dialog = () => screen.getByRole('dialog', { hidden: true })

function openDialog() {
  fireEvent.click(screen.getByRole('button', { name: 'Usuń ogłoszenie' }))
}

/** What the browser does on Escape: a cancelable `cancel`, then close unless prevented. */
function pressEscape() {
  const event = new Event('cancel', { cancelable: true })
  dialog().dispatchEvent(event)
  if (!event.defaultPrevented) (dialog() as HTMLDialogElement).close()
}

function deferred() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('DeleteListingDialog', () => {
  it('opens a labelled modal dialog naming the listing, with focus on "Anuluj"', () => {
    renderDialog()
    openDialog()

    expect(dialog()).toHaveAttribute('open')
    expect(dialog()).toHaveAccessibleName('Usunąć ogłoszenie?')
    expect(dialog()).toHaveAccessibleDescription(
      '„Wełniany płaszcz oversize” i wszystkie jego zdjęcia zostaną usunięte na stałe. Tej operacji nie można cofnąć.',
    )
    expect(screen.getByRole('button', { name: 'Anuluj' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Usuń ogłoszenie' })).toHaveAttribute('aria-haspopup', 'dialog')
  })

  it('closes on "Anuluj" without deleting and returns focus to the trigger', () => {
    renderDialog()
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }))

    expect(dialog()).not.toHaveAttribute('open')
    expect(mockedDelete).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Usuń ogłoszenie' })).toHaveFocus()
  })

  it('closes on Escape and on a click on the backdrop', () => {
    renderDialog()

    openDialog()
    pressEscape()
    expect(dialog()).not.toHaveAttribute('open')

    openDialog()
    fireEvent.click(dialog())
    expect(dialog()).not.toHaveAttribute('open')
    expect(mockedDelete).not.toHaveBeenCalled()
  })

  it('shows the deletion in progress and cannot be closed half-way', async () => {
    const pending = deferred()
    mockedDelete.mockReturnValueOnce(pending.promise)
    renderDialog()
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Usuń na stałe' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Usuwanie ogłoszenia i zdjęć…')
    expect(screen.getByRole('status')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Anuluj' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Usuwanie…/ })).toBeDisabled()

    pressEscape()
    fireEvent.click(dialog())
    expect(dialog()).toHaveAttribute('open')

    await act(async () => {
      pending.resolve()
      await pending.promise
    })
  })

  it('calls onDeleted while the listing is still in the store, then removes it', async () => {
    mockedDelete.mockResolvedValueOnce(undefined)
    const onDeleted = vi.fn()
    const { store } = renderDialog(onDeleted)
    onDeleted.mockImplementation(() => {
      expect(selectFirestoreListing(store.getState(), 'fs-1')).not.toBeNull()
    })
    openDialog()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Usuń na stałe' }))
    })

    expect(mockedDelete).toHaveBeenCalledWith(LISTING)
    expect(onDeleted).toHaveBeenCalledWith({ filesLeft: false })
    expect(selectFirestoreListing(store.getState(), 'fs-1')).toBeNull()
  })

  it('treats photos left in Storage as deleted: no error for the user', async () => {
    mockedDelete.mockRejectedValueOnce(new ListingPartiallyDeletedError(new Error('Storage down')))
    const { onDeleted } = renderDialog()
    openDialog()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Usuń na stałe' }))
    })

    expect(onDeleted).toHaveBeenCalledWith({ filesLeft: true })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an error, keeps the listing and retries from the same dialog', async () => {
    mockedDelete
      .mockRejectedValueOnce(new Error('Brak połączenia z internetem.'))
      .mockResolvedValueOnce(undefined)
    const { store, onDeleted } = renderDialog()
    openDialog()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Usuń na stałe' }))
    })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nie udało się usunąć ogłoszenia. Nic nie zostało usunięte – ogłoszenie jest nadal widoczne. Brak połączenia z internetem.',
    )
    expect(dialog()).toHaveAccessibleDescription(/Brak połączenia z internetem\./)
    expect(onDeleted).not.toHaveBeenCalled()
    expect(selectFirestoreListing(store.getState(), 'fs-1')).not.toBeNull()

    const retry = screen.getByRole('button', { name: 'Spróbuj ponownie' })
    expect(retry).toHaveFocus()

    await act(async () => {
      fireEvent.click(retry)
    })

    expect(mockedDelete).toHaveBeenCalledTimes(2)
    expect(onDeleted).toHaveBeenCalledTimes(1)
  })

  it('starts clean after an error when opened again', async () => {
    mockedDelete.mockRejectedValueOnce(new Error('Brak połączenia z internetem.'))
    renderDialog()
    openDialog()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Usuń na stałe' }))
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }))
    openDialog()

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Usuń na stałe' })).toBeInTheDocument()
  })
})

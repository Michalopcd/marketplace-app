// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../../data/mockListings'
import type { AuthState } from '../../redux/slices/authSlice'
import { favoritesReceived, favoritesSubscriptionStarted } from '../../redux/slices/favoritesSlice'
import { setupStore } from '../../redux/store'
import * as favoritesService from '../../services/favoritesService'
import { STALE_DATA_MESSAGE } from '../ui/StaleDataNotice'
import { ProductGrid } from './ProductGrid'

const listings = mockListings.slice(0, 3).map((listing, index) => ({ ...listing, id: `l${index}`, userId: 'bob' }))
const alice: AuthState = {
  status: 'authenticated',
  user: { uid: 'alice', email: 'alice@example.com', displayName: 'Alice' },
  error: null,
  profileStatus: 'ready',
}

function renderGrid(props: { isStale?: boolean; onFavoriteOutcome?: (message: string) => void } = {}) {
  const store = setupStore({ auth: alice })
  store.dispatch(favoritesSubscriptionStarted({ uid: 'alice', subscriptionId: 's1' }))
  store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['l1'], fromCache: false }))
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ProductGrid withFavorites listings={listings} {...props} />
      </MemoryRouter>
    </Provider>,
  )
  return store
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ProductGrid with favorites (Issue #59)', () => {
  it('shows each card’s heart from the store, with one live region for the whole grid', () => {
    renderGrid()

    expect(screen.getByRole('button', { name: `Ulubione: ${listings[0].title}` })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: `Ulubione: ${listings[1].title}` })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('status')).toHaveLength(1)
  })

  it('announces the user’s toggle in the grid’s region and passes it on', async () => {
    vi.spyOn(favoritesService, 'addFavorite').mockResolvedValue()
    const onFavoriteOutcome = vi.fn()
    renderGrid({ onFavoriteOutcome })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Ulubione: ${listings[0].title}` }))
    })

    expect(screen.getByRole('status')).toHaveTextContent('Dodano do ulubionych.')
    expect(onFavoriteOutcome).toHaveBeenCalledWith('Dodano do ulubionych.')
  })

  it('announces a favorite change even when the listings are stale', async () => {
    vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
    renderGrid({ isStale: true })
    expect(screen.getByRole('status')).toHaveTextContent(STALE_DATA_MESSAGE)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Ulubione: ${listings[1].title}` }))
    })

    expect(screen.getByRole('status')).toHaveTextContent('Usunięto z ulubionych.')
  })
})

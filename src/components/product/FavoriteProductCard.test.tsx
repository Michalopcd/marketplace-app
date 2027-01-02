// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../../data/mockListings'
import type { AuthState } from '../../redux/slices/authSlice'
import { checkFavorites, favoritesReceived, favoritesSubscriptionStarted } from '../../redux/slices/favoritesSlice'
import { setupStore, type AppStore } from '../../redux/store'
import * as favoritesService from '../../services/favoritesService'
import type { Listing } from '../../types/listing'
import { FavoriteProductCard } from './FavoriteProductCard'

const listing: Listing = { ...mockListings[0], id: 'listing-1', userId: 'bob' }
const heartName = `Ulubione: ${listing.title}`
const alice: AuthState = {
  status: 'authenticated',
  user: { uid: 'alice', email: 'alice@example.com', displayName: 'Alice' },
  error: null,
  profileStatus: 'ready',
}

function LoginProbe() {
  const location = useLocation()
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? ''
  return <p data-testid="login">login from {from}</p>
}

function renderCard(options: { auth?: AuthState; ids?: string[]; card?: Listing; onOutcome?: (message: string) => void } = {}) {
  const store: AppStore = setupStore(options.auth ? { auth: options.auth } : undefined)
  if (options.auth?.user) {
    store.dispatch(favoritesSubscriptionStarted({ uid: options.auth.user.uid, subscriptionId: 's1' }))
    store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: options.ids ?? [], fromCache: false }))
  }
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/marketplace?q=lampa']}>
        <Routes>
          <Route
            path="/marketplace"
            element={<FavoriteProductCard listing={options.card ?? listing} onFavoriteOutcome={options.onOutcome} />}
          />
          <Route path="/auth/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
  return store
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('FavoriteProductCard (Issue #59)', () => {
  it('asks about a favorite older than the live ones; the heart then removes it (Issue #84)', async () => {
    const find = vi.spyOn(favoritesService, 'findFavorites').mockResolvedValue([listing.id])
    const remove = vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
    const store = renderCard({ auth: alice })
    await act(async () => {
      const cursor = { id: 'newer', createdAt: { seconds: 1, nanoseconds: 0 } }
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['newer'], cursor, fromCache: false }))
    })
    await act(async () => void store.dispatch(checkFavorites()))
    expect(find).toHaveBeenCalledExactlyOnceWith('alice', [listing.id])
    expect(screen.getByRole('button', { name: heartName })).toHaveAttribute('aria-pressed', 'true')

    await act(async () => fireEvent.click(screen.getByRole('button', { name: heartName })))
    expect(remove).toHaveBeenCalledWith('alice', listing.id)
    expect(screen.getByRole('button', { name: heartName })).toHaveAttribute('aria-pressed', 'false')
  })

  it('adds the listing to the favorites in Firestore and reports it', async () => {
    const add = vi.spyOn(favoritesService, 'addFavorite').mockResolvedValue()
    const onOutcome = vi.fn()
    const store = renderCard({ auth: alice, onOutcome })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: heartName }))
    })

    expect(add).toHaveBeenCalledWith('alice', 'listing-1')
    expect(store.getState().favorites.ids).toEqual(['listing-1'])
    expect(screen.getByRole('button', { name: heartName })).toHaveAttribute('aria-pressed', 'true')
    expect(onOutcome).toHaveBeenCalledWith('Dodano do ulubionych.')
  })

  it('removes a saved favorite', async () => {
    const remove = vi.spyOn(favoritesService, 'removeFavorite').mockResolvedValue()
    const onOutcome = vi.fn()
    const store = renderCard({ auth: alice, ids: ['listing-1'], onOutcome })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: heartName }))
    })

    expect(remove).toHaveBeenCalledWith('alice', 'listing-1')
    expect(store.getState().favorites.ids).toEqual([])
    expect(screen.getByRole('button', { name: heartName })).toHaveAttribute('aria-pressed', 'false')
    expect(onOutcome).toHaveBeenCalledWith('Usunięto z ulubionych.')
  })

  it('sends one save for quick repeated clicks', async () => {
    let finish: () => void = () => {}
    const add = vi.spyOn(favoritesService, 'addFavorite').mockImplementation(
      () => new Promise<void>((resolve) => { finish = resolve }),
    )
    renderCard({ auth: alice })
    const heart = screen.getByRole('button', { name: heartName })

    fireEvent.click(heart)
    fireEvent.click(heart)
    fireEvent.click(heart)
    expect(heart).toHaveAttribute('aria-busy', 'true')
    await act(async () => finish())

    expect(add).toHaveBeenCalledTimes(1)
    expect(heart).toHaveAttribute('aria-pressed', 'true')
  })

  it('rolls back, shows and reports a Polish error when the save fails', async () => {
    vi.spyOn(favoritesService, 'addFavorite').mockRejectedValue(
      Object.assign(new Error('Firebase: raw unavailable'), { code: 'unavailable' }),
    )
    const onOutcome = vi.fn()
    renderCard({ auth: alice, onOutcome })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: heartName }))
    })

    expect(screen.getByRole('button', { name: heartName })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Nie udało się zapisać zmiany w ulubionych. Spróbuj ponownie.')).toBeVisible()
    expect(onOutcome).toHaveBeenCalledWith('Nie udało się zapisać zmiany w ulubionych. Spróbuj ponownie.')
    expect(screen.queryByText(/raw/)).not.toBeInTheDocument()
  })

  it('sends a guest to LOGIN with this page to come back to', () => {
    const add = vi.spyOn(favoritesService, 'addFavorite')
    renderCard({ auth: { status: 'unauthenticated', user: null, error: null, profileStatus: 'unknown' } })

    fireEvent.click(screen.getByRole('button', { name: heartName }))

    expect(add).not.toHaveBeenCalled()
    expect(screen.getByTestId('login')).toHaveTextContent('login from /marketplace')
  })

  it('shows no heart on the signed-in user’s own listing', () => {
    renderCard({ auth: alice, card: { ...listing, userId: 'alice' } })

    expect(screen.queryByRole('button', { name: heartName })).not.toBeInTheDocument()
  })

  it('follows the shared store: a change made elsewhere (details page, other device) shows at once', () => {
    const onOutcome = vi.fn()
    const store = renderCard({ auth: alice, onOutcome })

    act(() => {
      store.dispatch(favoritesReceived({ subscriptionId: 's1', ids: ['listing-1'], fromCache: false }))
    })

    expect(screen.getByRole('button', { name: heartName })).toHaveAttribute('aria-pressed', 'true')
    // Not the user's own click: nothing is announced.
    expect(onOutcome).not.toHaveBeenCalled()
  })
})

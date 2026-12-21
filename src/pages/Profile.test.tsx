// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { setupStore } from '../redux/store'
import { LISTING_DELETED_STATE } from '../utils/accountNotice'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { anna, signedIn } from '../test/authTestUtils'
import { renderWithProviders } from '../test/renderWithProviders'
import { ACCOUNT_CONTENT as C } from '../components/account/accountContent'
import { PROFILE_CONTENT } from '../components/profile/profileContent'
import * as listingsService from '../services/listingsService'
import * as usersService from '../services/usersService'
import type { PublicUser } from '../types/user'
import { profileSavedState } from '../utils/accountNotice'
import { Profile } from './Profile'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

const mockEnsureUserProfile = vi.fn()

vi.mock('../services/usersService', () => ({
  ensureUserProfile: (...args: unknown[]) => mockEnsureUserProfile(...args),
  checkAndRepairProfile: vi.fn(),
  getPublicUser: vi.fn(),
  isMockUser: vi.fn(),
  isFirestoreAvailable: vi.fn(),
}))

const annaProfile: PublicUser = {
  id: anna.uid,
  name: 'Anna',
  avatarUrl: null,
  bio: 'Sprzedaję rzeczy po dzieciach.',
  location: 'Kraków',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

beforeEach(() => {
  vi.mocked(usersService.getPublicUser).mockReset().mockResolvedValue(annaProfile)
  vi.spyOn(listingsService, 'subscribeToUserListings').mockImplementation((_uid, next) => {
    next({ listings: [], fromCache: false })
    return () => {}
  })
})

const renderProfile = (authOverrides = {}) =>
  renderWithProviders(<Profile />, {
    preloadedState: { auth: { ...signedIn, ...authOverrides } },
  })

// The one-time notice region comes first; "Moje ogłoszenia" has its own loading region.
const noticeRegion = () => screen.getAllByRole('status')[0]

const accountData = () => screen.getByRole('region', { name: 'Dane konta' })

describe('Profile', () => {
  it('shows one heading and the page title', () => {
    renderProfile()

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Mój profil' })).toBeInTheDocument()
    expect(document.title).toBe('Mój profil – NÓW Marketplace')
  })

  it('shows the e-mail only in the private account data', () => {
    renderProfile()

    const data = within(accountData())
    expect(data.getByText('E-mail').nextElementSibling).toHaveTextContent('anna@example.com')
    expect(data.getByText('Widoczny tylko dla Ciebie.')).toBeInTheDocument()
  })

  it('shows the public profile read from Firestore, with a link to edit it (Issue #57)', async () => {
    renderProfile()

    const card = await screen.findByRole('region', { name: 'Anna' })
    expect(within(card).getByRole('img', { name: 'Zdjęcie profilowe: Anna' })).toHaveTextContent('A')
    expect(card).toHaveTextContent('Kraków')
    expect(card).toHaveTextContent('Na NÓW od grudnia 2026')
    expect(card).toHaveTextContent('Sprzedaję rzeczy po dzieciach.')
    expect(within(card).getByRole('link', { name: 'Edytuj profil' })).toHaveAttribute('href', '/profile/edit')
    expect(card).not.toHaveTextContent('anna@example.com')
  })

  it('shows loading and reads nothing while the session check is running', () => {
    renderProfile({ profileStatus: 'checking' })

    expect(screen.getByRole('region', { name: PROFILE_CONTENT.card.loading })).toBeInTheDocument()
    expect(usersService.getPublicUser).not.toHaveBeenCalled()
  })

  it('reads the profile once it was created by the repair, not before (race fix)', async () => {
    mockEnsureUserProfile.mockResolvedValue(undefined)
    renderProfile({ profileStatus: 'missing' })
    expect(usersService.getPublicUser).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: C.repair.retryButton }))

    expect(await screen.findByRole('region', { name: 'Anna' })).toBeInTheDocument()
    expect(usersService.getPublicUser).toHaveBeenCalledTimes(1)
  })

  it('invites a bio when there is none', async () => {
    vi.mocked(usersService.getPublicUser).mockResolvedValue({ ...annaProfile, bio: '', location: undefined })
    renderProfile()

    const card = await screen.findByRole('region', { name: 'Anna' })
    expect(card).toHaveTextContent(PROFILE_CONTENT.card.noBio)
  })

  it('shows a profile error with retry, while the listings stay visible', async () => {
    vi.mocked(usersService.getPublicUser).mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(annaProfile)
    renderProfile()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(PROFILE_CONTENT.card.errorTitle)
    expect(screen.getByRole('region', { name: 'Moje ogłoszenia' })).toBeInTheDocument()

    fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(await screen.findByRole('region', { name: 'Anna' })).toBeInTheDocument()
  })

  // Issue #71: with profileStatus "ready", a read that returns no document used
  // to leave an empty space – no card, no message, no way to retry.
  it('#71: a missing profile document after "ready" shows a way to recover, not an empty space', async () => {
    vi.mocked(usersService.getPublicUser).mockResolvedValueOnce(null).mockResolvedValue(annaProfile)
    renderProfile()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Nie udało się wczytać profilu.')
    fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(await screen.findByRole('region', { name: 'Anna' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('#71: keeps the message and the retry while the profile still cannot be read', async () => {
    vi.mocked(usersService.getPublicUser).mockResolvedValue(null)
    renderProfile()

    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Spróbuj ponownie' }))

    await waitFor(() => expect(usersService.getPublicUser).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać profilu.')
    expect(screen.queryByRole('region', { name: 'Anna' })).not.toBeInTheDocument()
  })

  it('lists the user\'s own listings with an empty state and "Dodaj pierwsze ogłoszenie"', async () => {
    renderProfile()

    const section = screen.getByRole('region', { name: 'Moje ogłoszenia' })
    expect(await within(section).findByText(PROFILE_CONTENT.listings.emptyTitle)).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'Dodaj pierwsze ogłoszenie' })).toHaveAttribute('href', '/listing/create')
    expect(listingsService.subscribeToUserListings).toHaveBeenCalledWith(anna.uid, expect.any(Function), expect.any(Function))
  })

  it('shows ProfileRepairNotice when profileStatus is error', () => {
    renderProfile({ profileStatus: 'error' })

    expect(screen.getByRole('alert')).toHaveTextContent(C.repair.errorMessage)
  })

  it('shows ProfileRepairNotice when profileStatus is missing', () => {
    renderProfile({ profileStatus: 'missing' })

    expect(screen.getByRole('alert')).toHaveTextContent(C.repair.missingMessage)
  })

  it('does not show ProfileRepairNotice when profileStatus is ready', () => {
    renderProfile({ profileStatus: 'ready' })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not show ProfileRepairNotice when profileStatus is checking', () => {
    renderProfile({ profileStatus: 'checking' })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows ProfileRepairNotice when profileStatus is repairing', () => {
    renderProfile({ profileStatus: 'repairing' })

    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('retry button transitions from error to ready on successful repair', async () => {
    mockEnsureUserProfile.mockResolvedValue(undefined)
    const { store } = renderProfile({ profileStatus: 'error' })

    expect(screen.getByRole('alert')).toBeInTheDocument()

    const retryButton = screen.getByRole('button', { name: C.repair.retryButton })
    fireEvent.click(retryButton)

    await waitFor(() => {
      expect(store.getState().auth.profileStatus).toBe('ready')
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('retry button shows loading state and returns to error on failure', async () => {
    mockEnsureUserProfile.mockRejectedValue(new Error('Firestore down'))
    renderProfile({ profileStatus: 'error' })

    const retryButton = screen.getByRole('button', { name: C.repair.retryButton })
    fireEvent.click(retryButton)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(C.repair.errorMessage)
    })
    expect(screen.getByRole('button', { name: C.repair.retryButton })).toBeEnabled()
  })

  it('retry button with needsName shows name input and validates it', async () => {
    renderProfile({ profileStatus: 'missing', user: { ...anna, displayName: null } })

    expect(screen.getByLabelText(C.repair.nameLabel)).toBeInTheDocument()

    const retryButton = screen.getByRole('button', { name: C.repair.retryButton })
    fireEvent.click(retryButton)
    expect(screen.getByText(C.repair.nameRequired)).toBeInTheDocument()
  })

  it('retry with valid name calls ensureUserProfile and transitions to ready', async () => {
    mockEnsureUserProfile.mockResolvedValue(undefined)
    const { store } = renderProfile({ profileStatus: 'missing', user: { ...anna, displayName: null } })

    const nameInput = screen.getByLabelText(C.repair.nameLabel)
    fireEvent.change(nameInput, { target: { value: 'Anna' } })

    const retryButton = screen.getByRole('button', { name: C.repair.retryButton })
    fireEvent.click(retryButton)

    await waitFor(() => {
      expect(store.getState().auth.profileStatus).toBe('ready')
    })
    expect(mockEnsureUserProfile).toHaveBeenCalledWith(anna.uid, 'Anna')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  describe('after deleting a listing (Issue #40)', () => {
    function renderAfterDelete(state: unknown) {
      const router = createMemoryRouter([{ path: '/profile', element: <Profile /> }], {
        initialEntries: [{ pathname: '/profile', state }],
      })
      render(
        <Provider store={setupStore({ auth: signedIn })}>
          <RouterProvider router={router} />
        </Provider>,
      )
      return router
    }

    it('announces "Ogłoszenie zostało usunięte" once', async () => {
      const router = renderAfterDelete(LISTING_DELETED_STATE)

      // The text sits inside the live region (always on the page, see the
      // next test), so screen readers announce it when it is added.
      const status = noticeRegion()
      expect(await within(status).findByText('Ogłoszenie zostało usunięte')).toBeInTheDocument()
      // Dropped from the history entry, so a reload or "Dalej" doesn't repeat it.
      expect(router.state.location.state).toBeNull()
    })

    it('announces "Zapisano zmiany w profilu" after EDIT PROFILE (Issue #57)', async () => {
      const router = renderAfterDelete(profileSavedState(false))

      const status = noticeRegion()
      expect(await within(status).findByText('Zapisano zmiany w profilu.')).toBeInTheDocument()
      expect(router.state.location.state).toBeNull()
    })

    it('warns when Firebase Auth kept the old name (D3)', async () => {
      renderAfterDelete(profileSavedState(true))

      expect(await within(noticeRegion()).findByText(PROFILE_CONTENT.notices.profileSavedSessionFailed)).toBeInTheDocument()
    })

    it('keeps an empty live region on a normal visit, ready for the message', () => {
      renderAfterDelete(null)

      expect(screen.queryByText('Ogłoszenie zostało usunięte')).not.toBeInTheDocument()
      expect(noticeRegion()).toBeEmptyDOMElement()
    })
  })
})

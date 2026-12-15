// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { setupStore } from '../redux/store'
import { LISTING_DELETED_STATE } from '../utils/accountNotice'
import { describe, expect, it, vi } from 'vitest'
import { anna, signedIn } from '../test/authTestUtils'
import { renderWithProviders } from '../test/renderWithProviders'
import { ACCOUNT_CONTENT as C } from '../components/account/accountContent'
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

const renderProfile = (authOverrides = {}) =>
  renderWithProviders(<Profile />, {
    preloadedState: { auth: { ...signedIn, ...authOverrides } },
  })

const accountData = () => screen.getByRole('region', { name: 'Dane konta' })

describe('Profile', () => {
  it('shows one heading and the page title', () => {
    renderProfile()

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Moje konto' })).toBeInTheDocument()
    expect(document.title).toBe('Moje konto – NÓW Marketplace')
  })

  it("shows the user's name and e-mail, marking the e-mail as private", () => {
    renderProfile()

    const data = within(accountData())
    expect(data.getByText('Imię').nextElementSibling).toHaveTextContent('Anna')
    expect(data.getByText('E-mail').nextElementSibling).toHaveTextContent('anna@example.com')
    expect(data.getByText('Widoczny tylko dla Ciebie.')).toBeInTheDocument()
  })

  it.each([
    ['null', null],
    ['empty', ''],
    ['blank', '   '],
  ])('shows a placeholder when the name is %s', (_case, displayName) => {
    renderProfile({ user: { ...anna, displayName } })

    expect(within(accountData()).getByText('Imię').nextElementSibling).toHaveTextContent('Nie podano imienia')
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
      const status = screen.getByRole('status')
      expect(await within(status).findByText('Ogłoszenie zostało usunięte')).toBeInTheDocument()
      // Dropped from the history entry, so a reload or "Dalej" doesn't repeat it.
      expect(router.state.location.state).toBeNull()
    })

    it('keeps an empty live region on a normal visit, ready for the message', () => {
      renderAfterDelete(null)

      expect(screen.queryByText('Ogłoszenie zostało usunięte')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })
  })
})

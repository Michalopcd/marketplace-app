// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PROFILE_CONTENT as C } from '../components/profile/profileContent'
import { authStateChanged, profileStatusChanged } from '../redux/slices/authSlice'
import { setupStore } from '../redux/store'
import * as authService from '../services/authService'
import * as avatarService from '../services/avatarService'
import * as usersService from '../services/usersService'
import { anna, signedIn } from '../test/authTestUtils'
import type { PublicUser } from '../types/user'
import { ACCOUNT_CONTENT } from '../components/account/accountContent'
import { EditProfile } from './EditProfile'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
  updateSessionProfile: vi.fn(),
}))
vi.mock('../services/usersService', () => ({
  getPublicUser: vi.fn(),
  updateProfile: vi.fn(),
  ensureUserProfile: vi.fn(),
  checkAndRepairProfile: vi.fn(),
  isMockUser: vi.fn(),
  isFirestoreAvailable: vi.fn(),
}))
vi.mock('../services/avatarService', () => ({ uploadAvatar: vi.fn(), removeAvatar: vi.fn() }))

const profile: PublicUser = {
  id: anna.uid,
  name: 'Anna',
  avatarUrl: 'https://img/old.webp',
  bio: 'Stary opis',
  location: 'Kraków',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(usersService.getPublicUser).mockResolvedValue(profile)
  vi.mocked(usersService.updateProfile).mockResolvedValue()
  vi.mocked(avatarService.uploadAvatar).mockResolvedValue('https://img/new.webp')
  vi.mocked(avatarService.removeAvatar).mockResolvedValue()
  vi.mocked(authService.updateSessionProfile).mockResolvedValue()
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
})

function renderEdit(authOverrides = {}) {
  const store = setupStore({ auth: { ...signedIn, ...authOverrides } })
  const router = createMemoryRouter(
    [
      { path: '/profile/edit', element: <EditProfile /> },
      { path: '/profile', element: <p>PROFIL</p> },
    ],
    { initialEntries: ['/profile/edit'] },
  )
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>,
  )
  return { store, router }
}

/** The file input is named by its visible button text (WCAG 2.5.3). */
const photoInput = () => screen.getByLabelText(/^(Zmień zdjęcie|Dodaj zdjęcie|Wybierz inne)$/)
const field = (name: string) => screen.getByLabelText(name, { exact: false })
const save = () => act(async () => {
  fireEvent.click(screen.getByRole('button', { name: C.edit.save }))
})

describe('EditProfile (Issue #57)', () => {
  it('fills the form with the saved profile and titles the page', async () => {
    renderEdit()

    expect(await screen.findByDisplayValue('Stary opis')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: C.edit.title })).toBeInTheDocument()
    expect(document.title).toBe('Edytuj profil – NÓW Marketplace')
    expect(field(C.edit.nameLabel)).toHaveValue('Anna')
    expect(field(C.edit.locationLabel)).toHaveValue('Kraków')
    expect(screen.getByRole('img', { name: C.edit.currentPhoto })).toBeInTheDocument()
    expect(screen.getByText('10 / 500')).toBeInTheDocument()
  })

  it('#71: a profile that cannot be read after "ready" shows a retry, not an empty page', async () => {
    vi.mocked(usersService.getPublicUser).mockResolvedValueOnce(null)
    renderEdit()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(C.card.errorTitle)
    fireEvent.click(within(alert).getByRole('button', { name: C.card.retry }))

    expect(await screen.findByDisplayValue('Stary opis')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows field errors with a summary that links to the fields, and saves nothing', async () => {
    renderEdit()
    await screen.findByDisplayValue('Stary opis')

    fireEvent.change(field(C.edit.nameLabel), { target: { value: 'A' } })
    await save()

    const summary = screen.getByRole('alert')
    expect(summary).toHaveTextContent('Popraw 1 pole, aby zapisać zmiany:')
    expect(within(summary).getByRole('link')).toHaveAttribute('href', `#${field(C.edit.nameLabel).id}`)
    expect(field(C.edit.nameLabel)).toHaveAttribute('aria-invalid', 'true')
    expect(usersService.updateProfile).not.toHaveBeenCalled()
  })

  it('saves the text and the session name, then goes back to the profile', async () => {
    const { store, router } = renderEdit()
    await screen.findByDisplayValue('Stary opis')

    fireEvent.change(field(C.edit.nameLabel), { target: { value: 'Ania' } })
    fireEvent.change(field(C.edit.locationLabel), { target: { value: '' } })
    await save()

    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'))
    expect(usersService.updateProfile).toHaveBeenCalledWith(anna.uid, { name: 'Ania', bio: 'Stary opis', location: '' })
    expect(avatarService.uploadAvatar).not.toHaveBeenCalled()
    expect(store.getState().auth.user?.displayName).toBe('Ania')
    expect(router.state.location.state).toEqual({ accountNotice: 'profileSaved' })
  })

  it('previews a new photo locally and uploads it only on "Zapisz" (D4)', async () => {
    const { store } = renderEdit()
    await screen.findByDisplayValue('Stary opis')
    const file = new File(['x'], 'me.png', { type: 'image/png' })

    fireEvent.change(photoInput(), { target: { files: [file] } })

    expect(screen.getByRole('img', { name: C.edit.newPhoto }).querySelector('img')).toHaveAttribute('src', 'blob:preview')
    expect(screen.getByText(C.edit.pendingNew)).toBeInTheDocument()
    expect(avatarService.uploadAvatar).not.toHaveBeenCalled()

    await save()

    expect(avatarService.uploadAvatar).toHaveBeenCalledWith(anna.uid, file)
    expect(store.getState().auth.user?.photoURL).toBe('https://img/new.webp')
  })

  it('undoes a chosen photo without saving anything', async () => {
    renderEdit()
    await screen.findByDisplayValue('Stary opis')
    fireEvent.change(photoInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })

    fireEvent.click(screen.getByRole('button', { name: C.edit.undoPhoto }))

    expect(screen.getByRole('img', { name: C.edit.currentPhoto }).querySelector('img')).toHaveAttribute('src', 'https://img/old.webp')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
  })

  it('removes the photo on "Zapisz"', async () => {
    renderEdit()
    await screen.findByDisplayValue('Stary opis')

    fireEvent.click(screen.getByRole('button', { name: C.edit.removePhoto }))
    expect(screen.getByText(C.edit.pendingRemove)).toBeInTheDocument()
    await save()

    expect(avatarService.removeAvatar).toHaveBeenCalledWith(anna.uid)
  })

  it('stays on the form with the text saved when only the photo failed', async () => {
    vi.mocked(avatarService.uploadAvatar).mockRejectedValue(new Error('storage'))
    const { router } = renderEdit()
    await screen.findByDisplayValue('Stary opis')
    fireEvent.change(photoInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })

    await save()

    expect(await screen.findByRole('alert')).toHaveTextContent(C.edit.avatarFailed)
    expect(router.state.location.pathname).toBe('/profile/edit')
  })

  it('clears the photo error when the photo is undone or another file is chosen', async () => {
    vi.mocked(avatarService.uploadAvatar).mockRejectedValue(new Error('storage'))
    renderEdit()
    await screen.findByDisplayValue('Stary opis')
    fireEvent.change(photoInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })
    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent(C.edit.avatarFailed)

    fireEvent.change(photoInput(), { target: { files: [new File(['y'], 'b.png', { type: 'image/png' })] } })
    expect(screen.queryByText(C.edit.avatarFailed)).not.toBeInTheDocument()

    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent(C.edit.avatarFailed)
    fireEvent.click(screen.getByRole('button', { name: C.edit.undoPhoto }))
    expect(screen.queryByText(C.edit.avatarFailed)).not.toBeInTheDocument()

    // Retrying keeps the saved text: only the photo is uploaded again.
    vi.mocked(avatarService.uploadAvatar).mockResolvedValue('https://img/new.webp')
    fireEvent.change(photoInput(), { target: { files: [new File(['z'], 'c.png', { type: 'image/png' })] } })
    await save()
    expect(avatarService.uploadAvatar).toHaveBeenCalledTimes(3)
    expect(usersService.updateProfile).toHaveBeenLastCalledWith(anna.uid, { name: 'Anna', bio: 'Stary opis', location: 'Kraków' })
  })

  describe('when the session changes during a save (code review #57)', () => {
    const bob = { uid: 'uid-b', email: 'bob@example.com', displayName: 'Bob' }
    const bobProfile: PublicUser = { ...profile, id: bob.uid, name: 'Bob', bio: 'Opis Boba', avatarUrl: null }

    it("does not put A's name into B's session, does not navigate, and shows B's own data", async () => {
      vi.mocked(usersService.getPublicUser).mockImplementation(async (uid) => (uid === bob.uid ? bobProfile : profile))
      let finishSave = () => {}
      vi.mocked(usersService.updateProfile).mockImplementation(
        () => new Promise<void>((resolve) => { finishSave = resolve }),
      )
      const { store, router } = renderEdit()
      await screen.findByDisplayValue('Stary opis')

      fireEvent.change(field(C.edit.nameLabel), { target: { value: 'Ania' } })
      await save()
      act(() => {
        store.dispatch(authStateChanged(bob))
        // The auth listener then checks B's profile, as in the app.
        store.dispatch(profileStatusChanged({ uid: bob.uid, checkId: 'b1', result: 'checking' }))
        store.dispatch(profileStatusChanged({ uid: bob.uid, checkId: 'b1', result: 'ready' }))
      })
      await act(async () => {
        finishSave()
      })

      expect(authService.updateSessionProfile).toHaveBeenCalledWith(anna.uid, { displayName: 'Ania' })
      expect(store.getState().auth.user).toEqual(bob)
      expect(router.state.location.pathname).toBe('/profile/edit')
      // The form was rebuilt for B (key = uid), not left with A's values.
      expect(await screen.findByDisplayValue('Opis Boba')).toBeInTheDocument()
      expect(field(C.edit.nameLabel)).toHaveValue('Bob')
    })
  })

  it('keeps the changes in the form when saving fails', async () => {
    vi.mocked(usersService.updateProfile).mockRejectedValue(new Error('unavailable'))
    renderEdit()
    await screen.findByDisplayValue('Stary opis')
    fireEvent.change(field(C.edit.bioLabel), { target: { value: 'Nowy opis' } })

    await save()

    expect(await screen.findByRole('alert')).toHaveTextContent(C.edit.saveError)
    expect(field(C.edit.bioLabel)).toHaveValue('Nowy opis')
    expect(screen.getByRole('button', { name: C.edit.save })).toBeEnabled()
  })

  it('reports a session (Auth) failure on the profile page (D3)', async () => {
    vi.mocked(authService.updateSessionProfile).mockRejectedValue(new Error('auth'))
    const { router, store } = renderEdit()
    await screen.findByDisplayValue('Stary opis')
    fireEvent.change(field(C.edit.nameLabel), { target: { value: 'Ania' } })

    await save()

    await waitFor(() => expect(router.state.location.state).toEqual({ accountNotice: 'profileSavedSessionFailed' }))
    expect(store.getState().auth.user?.displayName).toBe('Ania')
  })

  it('shows an error with retry when the profile cannot be read', async () => {
    vi.mocked(usersService.getPublicUser).mockRejectedValueOnce(new Error('x'))
    renderEdit()

    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(await screen.findByDisplayValue('Stary opis')).toBeInTheDocument()
  })

  describe('while the profile is not ready (code review #57)', () => {
    it.each([
      ['missing', ACCOUNT_CONTENT.repair.missingMessage],
      ['error', ACCOUNT_CONTENT.repair.errorMessage],
    ] as const)('shows the repair notice and a way back when the profile is %s', (profileStatus, message) => {
      renderEdit({ profileStatus })

      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(screen.getByRole('link', { name: C.edit.back })).toHaveAttribute('href', '/profile')
      expect(screen.queryByRole('button', { name: C.edit.save })).not.toBeInTheDocument()
      expect(usersService.getPublicUser).not.toHaveBeenCalled()
    })

    it('shows the repair notice while repairing', () => {
      renderEdit({ profileStatus: 'repairing' })
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('shows loading while the session check runs', () => {
      renderEdit({ profileStatus: 'checking' })
      expect(screen.getByText(C.edit.loading)).toBeInTheDocument()
      expect(usersService.getPublicUser).not.toHaveBeenCalled()
    })

    it('opens the form once the repair created the profile', async () => {
      vi.mocked(usersService.ensureUserProfile).mockResolvedValue()
      renderEdit({ profileStatus: 'error' })

      fireEvent.click(screen.getByRole('button', { name: ACCOUNT_CONTENT.repair.retryButton }))

      expect(await screen.findByDisplayValue('Stary opis')).toBeInTheDocument()
    })
  })

  describe('accessibility and double submit (code review #57)', () => {
    it('names the file input after the visible button text', async () => {
      renderEdit()
      await screen.findByDisplayValue('Stary opis')
      expect(photoInput()).toHaveAccessibleName('Zmień zdjęcie')

      fireEvent.change(photoInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })
      expect(photoInput()).toHaveAccessibleName('Wybierz inne')
    })

    it('announces the bio counter only near the limit', async () => {
      renderEdit()
      await screen.findByDisplayValue('Stary opis')
      const live = () => document.querySelector('[data-bio-announcer]')

      expect(live()).toHaveTextContent('')
      fireEvent.change(field(C.edit.bioLabel), { target: { value: 'x'.repeat(460) } })
      expect(live()).toHaveTextContent('Zostało 40 znaków.')
      expect(screen.getByText('460 / 500')).not.toHaveAttribute('aria-live')
    })

    it('saves once when "Zapisz" is clicked twice in a row', async () => {
      let finish: () => void = () => {}
      vi.mocked(usersService.updateProfile).mockImplementation(() => new Promise<void>((done) => (finish = done)))
      renderEdit()
      await screen.findByDisplayValue('Stary opis')

      await act(async () => {
        const button = screen.getByRole('button', { name: C.edit.save })
        fireEvent.click(button)
        fireEvent.click(button)
      })
      await act(async () => finish())

      expect(usersService.updateProfile).toHaveBeenCalledTimes(1)
    })
  })

  describe('layout (visual comparison #57)', () => {
    it('shows the bio counter under the field', async () => {
      renderEdit()
      const bio = await screen.findByDisplayValue('Stary opis')
      const counter = screen.getByText('10 / 500')
      expect(bio.compareDocumentPosition(counter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // The label is followed straight by the field, not by a counter row.
      expect(screen.getByText(C.edit.bioLabel).closest('label')?.nextElementSibling).toBe(bio)
    })

    it('puts the photo next to its buttons on phones and tablets, stacked only in the narrow desktop column', async () => {
      renderEdit()
      await screen.findByDisplayValue('Stary opis')
      const photo = screen.getByRole('img', { name: C.edit.currentPhoto })
      const row = photo.parentElement
      expect(row).toHaveClass('flex', 'items-center', 'lg:flex-col')
      expect(row?.contains(screen.getByRole('button', { name: C.edit.removePhoto }))).toBe(true)
    })
  })
})

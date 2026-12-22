// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthState } from '../../redux/slices/authSlice'
import { setupStore } from '../../redux/store'
import * as authService from '../../services/authService'
import { anna, signedIn } from '../../test/authTestUtils'
import { LocationProbe } from '../../test/LocationProbe'
import { AUTH_ERROR_MESSAGES, AuthError } from '../../utils/authErrors'
import { PATHS } from '../../utils/paths'
import { AccountMenu } from './AccountMenu'

vi.mock('../../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
}))

const logout = vi.mocked(authService.logout)

beforeEach(() => {
  logout.mockReset()
})

function renderMenu({ auth = signedIn, path = PATHS.marketplace }: { auth?: AuthState; path?: string } = {}) {
  const store = setupStore({ auth })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <AccountMenu />
        <button type="button">Poza menu</button>
        <Routes>
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  )
  return { store }
}

const trigger = (name = 'Menu konta: Anna') => screen.getByRole('button', { name })
const location = () => screen.getByTestId('location').textContent

function openMenu(name?: string) {
  fireEvent.click(trigger(name))
  return screen.getByRole('list', { name: 'Konto' })
}

async function clickLogout() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Wyloguj się' }))
  })
}

describe('AccountMenu', () => {
  it('starts closed, with the name visible and the button linked to the list', () => {
    renderMenu()

    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(trigger()).toHaveTextContent('Anna')
    // Name from the text, not aria-label: it always contains the visible name (Issue #78).
    expect(trigger()).not.toHaveAttribute('aria-label')
    // Exactly once: the avatar's initial is hidden and does not repeat the name.
    expect(trigger()).toHaveAccessibleName('Menu konta: Anna')
    expect(screen.queryByRole('list', { name: 'Konto' })).not.toBeInTheDocument()
  })

  it('opens a list with the account details, the profile link and logout', () => {
    renderMenu()

    const list = openMenu()

    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(trigger()).toHaveAttribute('aria-controls', list.parentElement?.id)
    expect(screen.getByText(anna.email ?? '')).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: 'Moje konto' })).toHaveAttribute('href', PATHS.profile)
    expect(within(list).getByRole('button', { name: 'Wyloguj się' })).toBeInTheDocument()
  })

  it('names the button "Moje konto" when no name was saved', () => {
    renderMenu({ auth: { ...signedIn, user: { ...anna, displayName: null } } })

    expect(trigger('Menu konta: Moje konto')).toBeInTheDocument()
  })

  it('toggles closed with a second click', () => {
    renderMenu()
    openMenu()

    fireEvent.click(trigger())

    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes on Escape and returns focus to the button', () => {
    renderMenu()
    const list = openMenu()
    const link = within(list).getByRole('link', { name: 'Moje konto' })
    link.focus()

    fireEvent.keyDown(link, { key: 'Escape' })

    expect(screen.queryByRole('list', { name: 'Konto' })).not.toBeInTheDocument()
    expect(trigger()).toHaveFocus()
  })

  it('closes on a click outside, but not on a click inside', () => {
    renderMenu()
    openMenu()

    fireEvent.pointerDown(screen.getByText(anna.email ?? ''))
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Poza menu' }))
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes when focus leaves the menu with Tab', () => {
    renderMenu()
    const list = openMenu()
    const outside = screen.getByRole('button', { name: 'Poza menu' })

    fireEvent.blur(within(list).getByRole('button', { name: 'Wyloguj się' }), { relatedTarget: outside })

    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('goes to the profile and closes', () => {
    renderMenu()
    const list = openMenu()

    fireEvent.click(within(list).getByRole('link', { name: 'Moje konto' }))

    expect(location()).toBe(PATHS.profile)
    expect(screen.queryByRole('list', { name: 'Konto' })).not.toBeInTheDocument()
  })

  it('logs out on the home page', async () => {
    logout.mockResolvedValue()
    const { store } = renderMenu()
    openMenu()

    await clickLogout()

    expect(logout).toHaveBeenCalledTimes(1)
    expect(location()).toBe(PATHS.home)
    expect(store.getState().auth.status).toBe('unauthenticated')
    expect(store.getState().auth.user).toBeNull()
    expect(store.getState().auth.error).toBeNull()
  })

  it('shows the progress and logs out only once when clicked again', async () => {
    logout.mockReturnValue(new Promise(() => {}))
    renderMenu()
    openMenu()

    await clickLogout()
    const busy = screen.getByRole('button', { name: 'Wylogowywanie…' })
    await act(async () => {
      fireEvent.click(busy)
    })

    expect(logout).toHaveBeenCalledTimes(1)
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    // Not `disabled`: focus stays on the button, so the menu stays open.
    expect(busy).toBeEnabled()
  })

  it('keeps the menu open with an alert when Firebase cannot log out', async () => {
    logout.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.network, 'auth/network-request-failed'))
    const { store } = renderMenu()
    openMenu()

    await clickLogout()

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Nie udało się wylogować.')
    expect(alert).toHaveTextContent(AUTH_ERROR_MESSAGES.network)
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(store.getState().auth.status).toBe('authenticated')
  })

  it('clears the error when the menu is opened again', async () => {
    logout.mockRejectedValue(new AuthError(AUTH_ERROR_MESSAGES.network, 'auth/network-request-failed'))
    renderMenu()
    openMenu()
    await clickLogout()

    fireEvent.click(trigger())
    openMenu()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('AccountMenu – profile photo (Issue #57)', () => {
  const withPhoto: AuthState = { ...signedIn, user: { ...anna, photoURL: 'https://img/anna.webp' } }
  const profileLink = () => screen.getByRole('link', { name: 'Mój profil: Anna' })

  it('below 768 px is a 36×36 photo linking straight to the profile, without the name', () => {
    renderMenu({ auth: withPhoto })

    const link = profileLink()
    expect(link).toHaveAttribute('href', PATHS.profile)
    expect(link).toHaveClass('md:hidden')
    expect(link.querySelector('img')).toHaveAttribute('src', 'https://img/anna.webp')
    expect(link.querySelector('.size-9')).not.toBeNull()
    expect(link).not.toHaveTextContent('Anna')
  })

  it('shows the initial when the account has no photo', () => {
    renderMenu()
    expect(profileLink()).toHaveTextContent('A')
    expect(profileLink().querySelector('img')).toBeNull()
  })

  it('keeps the menu button with the photo and the name from 768 px', () => {
    renderMenu({ auth: withPhoto })
    const button = trigger()
    expect(button.parentElement).toHaveClass('max-md:hidden')
    expect(button.querySelector('img')).toHaveAttribute('src', 'https://img/anna.webp')
    expect(button).toHaveTextContent('Anna')
  })

  it('names the photo link just "Mój profil" when no name was saved', () => {
    renderMenu({ auth: { ...signedIn, user: { ...anna, displayName: null } } })
    expect(screen.getByRole('link', { name: 'Mój profil' })).toBeInTheDocument()
  })
})

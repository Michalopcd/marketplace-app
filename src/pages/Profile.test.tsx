// @vitest-environment jsdom
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AuthState } from '../redux/slices/authSlice'
import { anna, signedIn } from '../test/authTestUtils'
import { renderWithProviders } from '../test/renderWithProviders'
import { AUTH_ERROR_MESSAGES, PROFILE_UPDATE_ERROR_MESSAGE } from '../utils/authErrors'
import { Profile } from './Profile'

const renderProfile = (auth: AuthState = signedIn) => renderWithProviders(<Profile />, { preloadedState: { auth } })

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
    renderProfile({ ...signedIn, user: { ...anna, displayName } })

    expect(within(accountData()).getByText('Imię').nextElementSibling).toHaveTextContent('Nie podano imienia')
  })

  it('warns that the name was not saved after registration (profileError)', () => {
    renderProfile({ status: 'authenticated', user: { ...anna, displayName: null }, error: PROFILE_UPDATE_ERROR_MESSAGE })

    expect(screen.getByRole('status')).toHaveTextContent(PROFILE_UPDATE_ERROR_MESSAGE)
  })

  it.each([null, AUTH_ERROR_MESSAGES.network, AUTH_ERROR_MESSAGES.unknown])(
    'shows no warning for the auth error %s',
    (error) => {
      renderProfile({ ...signedIn, error })

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.queryByText(PROFILE_UPDATE_ERROR_MESSAGE)).not.toBeInTheDocument()
    },
  )
})

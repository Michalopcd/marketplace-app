// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { AuthState } from '../../redux/slices/authSlice'
import { setupStore } from '../../redux/store'
import { signedIn, signedOut } from '../../test/authTestUtils'
import { PATHS } from '../../utils/paths'
import { AUTH_CONTENT } from './authContent'
import { ProtectedRoute } from './ProtectedRoute'

const checking: AuthState = { status: 'checking', user: null, error: null, profileStatus: 'unknown' }

/** The login route reports the location state it received, as JSON. */
function LoginProbe() {
  const { state } = useLocation()
  return <p data-testid="login-state">{JSON.stringify(state)}</p>
}

function renderProtected(auth: AuthState, path = `${PATHS.profile}?tab=dane`) {
  render(
    <Provider store={setupStore({ auth })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path={PATHS.profile} element={<h1>Moje konto</h1>} />
          </Route>
          <Route path={PATHS.login} element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

describe('ProtectedRoute', () => {
  it('shows the session check while Firebase restores the session, without redirecting', () => {
    renderProtected(checking)

    expect(screen.getByRole('status')).toHaveTextContent(AUTH_CONTENT.checking)
    expect(screen.queryByRole('heading', { name: 'Moje konto' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('login-state')).not.toBeInTheDocument()
  })

  it('sends a guest to the login page with the page to return to in state.from', () => {
    renderProtected(signedOut)

    expect(screen.queryByRole('heading', { name: 'Moje konto' })).not.toBeInTheDocument()
    expect(JSON.parse(screen.getByTestId('login-state').textContent ?? 'null')).toEqual({
      from: { pathname: PATHS.profile, search: '?tab=dane' },
    })
  })

  it('shows the protected page to a signed-in user', () => {
    renderProtected(signedIn)

    expect(screen.getByRole('heading', { name: 'Moje konto' })).toBeInTheDocument()
    expect(screen.queryByTestId('login-state')).not.toBeInTheDocument()
  })
})

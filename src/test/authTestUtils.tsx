import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { AuthState } from '../redux/slices/authSlice'
import { setupStore } from '../redux/store'
import type { AuthUser } from '../types/auth'
import { PATHS } from '../utils/paths'
import { LocationProbe } from './LocationProbe'

export const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }
export const signedOut: AuthState = { status: 'unauthenticated', user: null, error: null, profileStatus: 'unknown' }
export const signedIn: AuthState = { status: 'authenticated', user: anna, error: null, profileStatus: 'ready' }

/**
 * Renders an auth page at `path` with its real route plus catch-all pages, so tests
 * can see where a redirect leads (DOM tests only).
 */
export function renderAuthPage(
  page: ReactElement,
  path: string,
  { auth = signedOut, state }: { auth?: AuthState; state?: unknown } = {},
) {
  const store = setupStore({ auth })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Routes>
          <Route path={path} element={page} />
          <Route path={path === PATHS.login ? PATHS.register : PATHS.login} element={<p>Druga strona auth</p>} />
          <Route path="*" element={<p>Inna strona</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  )
  return { store }
}

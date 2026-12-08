import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../../hooks/useAuth'
import { PATHS } from '../../utils/paths'
import { returnState } from '../../utils/returnLocation'
import { PageLoader } from '../ui/PageLoader'
import { AUTH_CONTENT } from './authContent'

/**
 * Layout route for pages that need a signed-in user (Issue #25). Its child routes
 * render in the `<Outlet />`; later sprints add theirs without changing this file.
 *
 * While Firebase restores the session nothing is decided, so a reload of a protected
 * page never flashes the login form. A guest goes to LOGIN with the page in
 * `state.from`, which LOGIN validates and returns to after signing in.
 */
export function ProtectedRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'checking') return <PageLoader label={AUTH_CONTENT.checking} />

  if (status === 'unauthenticated') {
    return <Navigate to={PATHS.login} replace state={returnState(location)} />
  }

  return <Outlet />
}

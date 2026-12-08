import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AUTH_ERROR_MESSAGES } from '../utils/authErrors'
import { PATHS } from '../utils/paths'
import { useAuth } from './useAuth'

interface Options {
  /** Called after Firebase has signed the user out, e.g. to close the drawer. */
  onLoggedOut?: () => void
}

/**
 * Logout for the account menus (Issue #25): the user lands on the home page.
 *
 * The order matters. Signing out on a protected page (e.g. /profile) would let
 * ProtectedRoute send the now signed-out user to LOGIN. So the hook first goes
 * home, and signs out in an effect, i.e. only once the home page has been committed.
 * A failure keeps the user signed in and returns the Polish message as `error`.
 */
export function useLogout({ onLoggedOut }: Options = {}) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Guards against a second signOut while the first is running (effects re-run on every render).
  const isSigningOut = useRef(false)

  useEffect(() => {
    if (!isLoggingOut || pathname !== PATHS.home || isSigningOut.current) return
    isSigningOut.current = true
    logout()
      .then(() => onLoggedOut?.())
      .catch((reason: unknown) => {
        setError(typeof reason === 'string' ? reason : AUTH_ERROR_MESSAGES.unknown)
      })
      .finally(() => {
        isSigningOut.current = false
        setIsLoggingOut(false)
      })
  }, [isLoggingOut, pathname, logout, onLoggedOut])

  const logOut = () => {
    if (isLoggingOut) return
    setError(null)
    setIsLoggingOut(true)
    void navigate(PATHS.home, { replace: true })
  }

  return { logOut, isLoggingOut, error, clearError: () => setError(null) }
}

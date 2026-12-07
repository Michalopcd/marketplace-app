import { useEffect } from 'react'
import { useAppDispatch } from '../redux/hooks'
import { authStateChanged, authUnavailable } from '../redux/slices/authSlice'
import { subscribeToAuthChanges } from '../services/authService'

/**
 * Keeps Redux in step with the Firebase session (Issue #23). Mounted once, in
 * RootLayout. Firebase restores a saved session after a page reload and reports
 * it here, which ends the initial "checking" status.
 */
export function useAuthListener(): void {
  const dispatch = useAppDispatch()

  useEffect(() => {
    try {
      return subscribeToAuthChanges((user) => {
        dispatch(authStateChanged(user))
      })
    } catch (error) {
      // E.g. no Firebase configuration: the rest of the app keeps working, signed out.
      console.error('Firebase Authentication is unavailable.', error)
      dispatch(authUnavailable())
      return undefined
    }
  }, [dispatch])
}

import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  authErrorCleared,
  loginUser,
  logoutUser,
  registerUser,
  selectAuthError,
  selectAuthStatus,
  selectCurrentUser,
  selectProfileStatus,
} from '../redux/slices/authSlice'

/**
 * Auth state and actions for components (Issue #23). The actions resolve with the
 * thunk result and reject with the Polish error message, so a form can `await` them;
 * the same message is also kept in `error`.
 */
export function useAuth() {
  const dispatch = useAppDispatch()
  const user = useAppSelector(selectCurrentUser)
  const status = useAppSelector(selectAuthStatus)
  const error = useAppSelector(selectAuthError)
  const profileStatus = useAppSelector(selectProfileStatus)

  return {
    user,
    status,
    error,
    profileStatus,
    isAuthenticated: status === 'authenticated',
    isChecking: status === 'checking',
    register: (name: string, email: string, password: string) =>
      dispatch(registerUser({ name, email, password })).unwrap(),
    login: (email: string, password: string) => dispatch(loginUser({ email, password })).unwrap(),
    logout: () => dispatch(logoutUser()).unwrap(),
    clearError: () => {
      dispatch(authErrorCleared())
    },
  }
}

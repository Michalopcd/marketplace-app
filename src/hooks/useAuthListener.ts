
import { useEffect, useRef } from 'react'
import { useAppDispatch } from '../redux/hooks'
import {
  authStateChanged,
  authUnavailable,
  profileStatusChanged,
} from '../redux/slices/authSlice'
import { subscribeToAuthChanges } from '../services/authService'
import { checkAndRepairProfile } from '../services/usersService'

export function useAuthListener(): void {
  const dispatch = useAppDispatch()
  const generation = useRef(0)

  useEffect(() => {
    try {
      const unsubscribe = subscribeToAuthChanges(
        (user) => {
          const gen = ++generation.current

          dispatch(authStateChanged(user))

          if (!user) return

          dispatch(profileStatusChanged('checking'))

          checkAndRepairProfile(user.uid, user.displayName)
            .then((result) => {
              if (generation.current === gen) {
                dispatch(profileStatusChanged(result))
              }
            })
            .catch(() => {
              if (generation.current === gen) {
                dispatch(profileStatusChanged('error'))
              }
            })
        },
        (error) => {
          ++generation.current

          console.error(
            'Firebase Authentication listener failed.',
            error,
          )

          dispatch(authUnavailable())
        },
      )

      return () => {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- invalidates pending checks on cleanup
  ++generation.current
  unsubscribe()
}
    } catch (error) {
      console.error(
        'Firebase Authentication is unavailable.',
        error,
      )

      dispatch(authUnavailable())

      return undefined
    }
  }, [dispatch])
}


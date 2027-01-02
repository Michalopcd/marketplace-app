
import { nanoid } from '@reduxjs/toolkit'
import { useEffect, useRef } from 'react'
import { useAppDispatch, useAppStore } from '../redux/hooks'
import {
  authStateChanged,
  authUnavailable,
  profileStatusChanged,
  selectIsProfileConfirmed,
} from '../redux/slices/authSlice'
import { subscribeToAuthChanges } from '../services/authService'
import { checkAndRepairProfile } from '../services/usersService'

export function useAuthListener(): void {
  const dispatch = useAppDispatch()
  const store = useAppStore()
  const generation = useRef(0)

  useEffect(() => {
    try {
      const unsubscribe = subscribeToAuthChanges(
        (user) => {
          const gen = ++generation.current

          dispatch(authStateChanged(user))

          if (!user) return

          // This session already confirmed the profile (registration or repair):
          // a late Auth event needs no check, so "ready" never flips to "checking" (D2).
          if (selectIsProfileConfirmed(store.getState(), user.uid)) return

          // Each check has its own id; the store accepts only the result of the
          // check it still awaits, for this account (Issue #67).
          const uid = user.uid
          const checkId = nanoid()
          dispatch(profileStatusChanged({ uid, checkId, result: 'checking' }))

          checkAndRepairProfile(uid, user.displayName)
            .then(({ status, avatarUrl }) => {
              if (generation.current === gen) {
                dispatch(profileStatusChanged({ uid, checkId, result: status, avatarUrl }))
              }
            })
            .catch(() => {
              if (generation.current === gen) {
                dispatch(profileStatusChanged({ uid, checkId, result: 'error' }))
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
  }, [dispatch, store])
}


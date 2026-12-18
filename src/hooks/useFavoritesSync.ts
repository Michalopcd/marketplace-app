import { nanoid } from '@reduxjs/toolkit'
import { useEffect } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import { selectCurrentUser } from '../redux/slices/authSlice'
import {
  favoritesCleared,
  favoritesReceived,
  favoritesSubscriptionFailed,
  favoritesSubscriptionStarted,
  favoritesSubscriptionStopped,
  selectFavoritesRetryCount,
} from '../redux/slices/favoritesSlice'
import { subscribeToFavorites } from '../services/favoritesService'

/**
 * Keeps the favorites of the signed-in user in the store (Issue #58), mounted
 * once in RootLayout. It listens after sign-in, and on sign-out or an account
 * change it stops and clears them. Each subscription has its own id, so the
 * store ignores whatever a stopped listener still delivers (StrictMode, retry,
 * the previous account). "Spróbuj ponownie" bumps `retryCount`.
 */
export function useFavoritesSync(): void {
  const dispatch = useAppDispatch()
  const uid = useAppSelector(selectCurrentUser)?.uid
  const retryCount = useAppSelector(selectFavoritesRetryCount)

  useEffect(() => {
    if (!uid) {
      dispatch(favoritesCleared())
      return
    }

    const subscriptionId = `${retryCount}-${nanoid()}`
    dispatch(favoritesSubscriptionStarted({ uid, subscriptionId }))

    const unsubscribe = subscribeToFavorites(
      uid,
      ({ ids, fromCache }) => {
        dispatch(favoritesReceived({ subscriptionId, ids, fromCache }))
      },
      (error) => {
        dispatch(favoritesSubscriptionFailed({ subscriptionId, error: error.message }))
      },
    )

    return () => {
      unsubscribe()
      dispatch(favoritesSubscriptionStopped(subscriptionId))
    }
  }, [dispatch, uid, retryCount])
}

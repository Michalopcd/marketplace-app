import { nanoid } from '@reduxjs/toolkit'
import { useEffect } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  listingsSnapshotReceived,
  listingsSubscriptionFailed,
  listingsSubscriptionStarted,
  listingsSubscriptionStopped,
  selectIsListingsListenerNeeded,
  selectListingsRetryCount,
} from '../redux/slices/listingsSlice'
import { subscribeToListings } from '../services/listingsService'

/**
 * The app's single real-time listener for listings (Issue #54), mounted once in
 * RootLayout. It starts when FAVORITES asks for it (`useListingsRequest`): it downloads the
 * whole collection, so no other page uses it since Issue #84. It then keeps running across pages. Each subscription has its own id, so the store ignores whatever a
 * stopped or replaced listener still delivers (StrictMode remounts, retries).
 * "Spróbuj ponownie" bumps `retryCount`, which subscribes again.
 */
export function useListingsSubscription(): void {
  const dispatch = useAppDispatch()
  const retryCount = useAppSelector(selectListingsRetryCount)
  const isNeeded = useAppSelector(selectIsListingsListenerNeeded)

  useEffect(() => {
    // Not before FAVORITES is opened; once started it stays for the whole visit.
    if (!isNeeded) return

    const subscriptionId = `${retryCount}-${nanoid()}`
    dispatch(listingsSubscriptionStarted(subscriptionId))

    const unsubscribe = subscribeToListings(
      ({ listings, fromCache }) => {
        dispatch(listingsSnapshotReceived({ subscriptionId, listings, fromCache }))
      },
      (error) => {
        dispatch(listingsSubscriptionFailed({ subscriptionId, error: error.message }))
      },
    )

    return () => {
      unsubscribe()
      dispatch(listingsSubscriptionStopped(subscriptionId))
    }
  }, [dispatch, retryCount, isNeeded])
}

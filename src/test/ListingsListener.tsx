import { useListingsSubscription } from '../hooks/useListingsSubscription'

/** Mounts the app's listings listener, as RootLayout does (page tests render pages alone). */
export function ListingsListener() {
  useListingsSubscription()
  return null
}

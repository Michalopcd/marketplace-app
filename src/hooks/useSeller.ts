import { useEffect, useState } from 'react'
import { getPublicUser } from '../services/usersService'
import type { PublicUser, UserId } from '../types/user'

export const FETCH_SELLER_ERROR = 'Nie udało się pobrać danych sprzedającego.'

export interface SellerRequest {
  /** Public profile only – never the e-mail (CLAUDE.md → PublicUser). */
  seller: PublicUser | null
  isLoading: boolean
  error: string | null
}

interface SellerResult {
  userId: UserId
  seller: PublicUser | null
  error: string | null
}

/**
 * Loads the seller shown on PRODUCT DETAILS. The answer is stored with the id it
 * belongs to: loading is derived from it, so a late answer for a previous id is
 * never shown and no state is reset synchronously in the effect.
 */
export function useSeller(userId: UserId | null): SellerRequest {
  const [result, setResult] = useState<SellerResult | null>(null)

  useEffect(() => {
    if (userId === null) return
    let isCurrent = true

    getPublicUser(userId).then(
      (seller) => {
        if (isCurrent) setResult({ userId, seller, error: null })
      },
      () => {
        if (isCurrent) setResult({ userId, seller: null, error: FETCH_SELLER_ERROR })
      },
    )

    return () => {
      isCurrent = false
    }
  }, [userId])

  if (userId === null) return { seller: null, isLoading: false, error: null }
  if (result?.userId !== userId) return { seller: null, isLoading: true, error: null }
  return { seller: result.seller, isLoading: false, error: result.error }
}

import { useEffect } from 'react'
import { useAppSelector } from '../../redux/hooks'
import { selectCurrentUser } from '../../redux/slices/authSlice'
import { useFavoriteOutcome } from '../../hooks/useFavoriteOutcome'
import { useFavoriteToggle } from '../../hooks/useFavoriteToggle'
import type { Listing } from '../../types/listing'
import { PRODUCT_DETAILS } from '../product-details/productDetailsContent'
import { ProductCard } from './ProductCard'

interface Props {
  listing: Listing
  /** The user's own toggle ended with this message (success or failed save): the list announces it. */
  onFavoriteOutcome?: (message: string) => void
  /** The user pressed this card's heart (before the save starts). */
  onFavoriteClick?: (listing: Listing) => void
}

/**
 * ProductCard with a working heart (Issue #59): the same `useFavoriteToggle` as
 * PRODUCT DETAILS (Firestore save, rollback, guest → LOGIN and back), so every
 * view reads one Redux state. No heart on the signed-in user's own listing.
 */
export function FavoriteProductCard({ listing, onFavoriteOutcome, onFavoriteClick }: Props) {
  const uid = useAppSelector(selectCurrentUser)?.uid
  const { isFavorite, isPending, toggle, saveFailed } = useFavoriteToggle(listing.id)
  const { success, markClick } = useFavoriteOutcome(isFavorite, isPending)

  useEffect(() => {
    if (success) onFavoriteOutcome?.(success)
  }, [success, onFavoriteOutcome])

  useEffect(() => {
    if (saveFailed) onFavoriteOutcome?.(PRODUCT_DETAILS.favoriteFailed)
  }, [saveFailed, onFavoriteOutcome])

  if (uid === listing.userId) return <ProductCard listing={listing} />

  return (
    <ProductCard
      listing={listing}
      isFavorite={isFavorite}
      isFavoritePending={isPending}
      favoriteError={saveFailed ? PRODUCT_DETAILS.favoriteFailed : null}
      onToggleFavorite={() => {
        onFavoriteClick?.(listing)
        markClick()
        toggle()
      }}
    />
  )
}

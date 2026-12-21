import { useCallback, useState, type ReactNode } from 'react'
import type { Listing } from '../../types/listing'
import { EmptyState } from '../ui/EmptyState'
import { ErrorMessage } from '../ui/ErrorMessage'
import { STALE_DATA_MESSAGE, StaleDataNotice } from '../ui/StaleDataNotice'
import { FavoriteProductCard } from './FavoriteProductCard'
import { ProductCard } from './ProductCard'
import { ProductCardSkeleton } from './ProductCardSkeleton'

interface ProductGridProps {
  listings: readonly Listing[]
  isLoading?: boolean
  /** User-facing error message; replaces the grid when set. */
  error?: string | null
  /** The listings come from the local cache only: a notice says they may be out of date. */
  isStale?: boolean
  onRetry?: () => void
  skeletonCount?: number
  emptyTitle?: string
  /** Announced while loading (default: "Ładowanie produktów…"). */
  loadingLabel?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  favoriteIds?: ReadonlySet<Listing['id']>
  onToggleFavorite?: (listingId: Listing['id']) => void
  /** A sidebar takes width from lg (MARKETPLACE filters): 3 columns at lg, 4 from xl. */
  withSidebar?: boolean
  /** 3 columns from md, 4 from lg ("Moje ogłoszenia", Issue #57). */
  threeOnTablet?: boolean
  /** Cards with a working favorite heart (Redux + Firestore, Issue #59). */
  withFavorites?: boolean
  /** The user's own favorite toggle on a card ended with this message. */
  onFavoriteOutcome?: (message: string) => void
  /** A card's heart was pressed (FAVORITES: which card the user is removing). */
  onFavoriteClick?: (listing: Listing) => void
  /** Owner actions under each card, e.g. "Edytuj" in "Moje ogłoszenia" (Issue #57). */
  renderActions?: (listing: Listing) => ReactNode
}

/** Mobile-first, as in Figma Make: 2 columns on phones and tablets, 4 on desktop. */
const gridBaseClassName =
  'grid grid-cols-2 gap-x-2.5 gap-y-7 md:gap-x-4 md:gap-y-9 lg:gap-x-[18px]'

const gridColumns = (withSidebar: boolean, threeOnTablet: boolean) =>
  `${gridBaseClassName} ${
    withSidebar ? 'lg:grid-cols-3 xl:grid-cols-4' : threeOnTablet ? 'md:grid-cols-3 lg:grid-cols-4' : 'lg:grid-cols-4'
  }`

export function ProductGrid(props: ProductGridProps) {
  const showStale = Boolean(props.isStale) && !props.isLoading && !props.error
  // The latest favorite outcome of a card (Issue #59): one live region per grid,
  // not one per card. It wins over the stale notice, being the newer event.
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null)
  const { onFavoriteOutcome } = props
  const handleFavoriteOutcome = useCallback(
    (message: string) => {
      setFavoriteMessage(message)
      onFavoriteOutcome?.(message)
    },
    [onFavoriteOutcome],
  )

  return (
    <>
      <p role="status" className="sr-only">
        {props.isLoading
          ? (props.loadingLabel ?? 'Ładowanie produktów…')
          : (favoriteMessage ?? (showStale ? STALE_DATA_MESSAGE : ''))}
      </p>

      {showStale && <StaleDataNotice announcedElsewhere />}

      <ProductGridContent {...props} onFavoriteOutcome={handleFavoriteOutcome} />
    </>
  )
}

function ProductGridContent({
  listings,
  isLoading = false,
  error = null,
  onRetry,
  skeletonCount = 8,
  emptyTitle = 'Brak produktów',
  emptyDescription = 'Nie znaleźliśmy tu jeszcze żadnych ogłoszeń. Zajrzyj później.',
  emptyAction,
  favoriteIds,
  onToggleFavorite,
  withSidebar = false,
  threeOnTablet = false,
  renderActions,
  withFavorites = false,
  onFavoriteOutcome,
  onFavoriteClick,
}: ProductGridProps) {
  const gridClassName = gridColumns(withSidebar, threeOnTablet)

  if (isLoading) {
    const safeCount = Number.isFinite(skeletonCount)
      ? Math.max(0, Math.floor(skeletonCount))
      : 0

    return (
      <div aria-hidden="true" className={gridClassName}>
        {Array.from({ length: safeCount }, (_, index) => (
          <ProductCardSkeleton key={index} />
        ))}
      </div>
    )
  }

  if (error) {
    return <ErrorMessage message={error} onRetry={onRetry} />
  }

  if (listings.length === 0) {
    return (
      <EmptyState
        compact
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    )
  }

  return (
    <ul className={gridClassName}>
      {listings.map((listing) => (
        <li key={listing.id} className="min-w-0">
          {withFavorites ? (
            <FavoriteProductCard
              listing={listing}
              onFavoriteOutcome={onFavoriteOutcome}
              onFavoriteClick={onFavoriteClick}
            />
          ) : (
            <ProductCard
              listing={listing}
              isFavorite={favoriteIds?.has(listing.id) ?? false}
              onToggleFavorite={onToggleFavorite}
            />
          )}
          {renderActions && (
            <div data-card-actions className="mt-2.5">
              {renderActions(listing)}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

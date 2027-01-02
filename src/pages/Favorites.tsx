import { useCallback, useEffect, useRef, useState } from 'react'
import { FAVORITES_CONTENT as C } from '../components/favorites/favoritesContent'
import { LoadMore } from '../components/marketplace/LoadMore'
import { ProductGrid } from '../components/product/ProductGrid'
import { ButtonLink } from '../components/ui/ButtonLink'
import { Container } from '../components/ui/Container'
import { Eyebrow } from '../components/ui/Eyebrow'
import { useFavoriteListings } from '../hooks/useFavoriteListings'
import { useFocusFirstNewCard } from '../hooks/useFocusFirstNewCard'
import { useAppSelector } from '../redux/hooks'
import { selectIsFavorite, selectIsFavoritePending } from '../redux/slices/favoritesSlice'
import type { Listing } from '../types/listing'
import { APP_NAME, MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { PATHS } from '../utils/paths'

/**
 * FAVORITES (Issue #59): the signed-in user's saved listings, live. A heart
 * click removes the card at once (optimistic save, #58) and moves focus to the
 * heading, as the focused button is gone. "Usunięto z ulubionych" is announced
 * only once Firestore confirms the save; a failed save brings the card back with
 * the error (announced by the grid) and no success message.
 */
export function Favorites() {
  const { listings, isLoading, error, isStale, retry, hasMore, isLoadingMore, loadMoreError, loadMore } =
    useFavoriteListings()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  const focusFirstNewCard = useFocusFirstNewCard({
    resultsRef,
    criteria: '',
    count: listings.length,
    isLoadingMore,
    hasMore,
  })
  const [removedMessage, setRemovedMessage] = useState<string | null>(null)

  // The card whose heart the user pressed, until its save ends (a removal from
  // another device is not announced).
  const [removing, setRemoving] = useState<Listing | null>(null)
  const removingId = removing?.id ?? ''
  const isSaving = useAppSelector((state) => selectIsFavoritePending(state, removingId))
  const stillFavorite = useAppSelector((state) => selectIsFavorite(state, removingId))
  const isHidden = removing !== null && !listings.some((listing) => listing.id === removing.id)
  const handleFavoriteClick = useCallback((listing: Listing) => {
    setRemoving(listing)
    setRemovedMessage(null)
  }, [])

  // Adjusting state while rendering (React's pattern for reacting to new data).
  // The save has ended: confirmed (no longer a favorite) or rolled back.
  if (removing && !isSaving) {
    setRemoving(null)
    if (!stillFavorite) setRemovedMessage(C.removed(removing.title))
  }

  // The pressed button is gone with its card: keep focus on the page.
  useEffect(() => {
    if (!isHidden) return
    const focused = document.activeElement
    if (!focused || focused === document.body) headingRef.current?.focus()
  }, [isHidden])

  return (
    <div className="bg-cream">
      <title>{`${C.title} – ${APP_NAME}`}</title>
      <Container className="py-10 md:pt-18 md:pb-20">
        <Eyebrow>{C.eyebrow}</Eyebrow>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-3.5 font-display text-[34px] leading-[1.05] tracking-[-0.02em] focus:outline-none md:mt-4 md:text-5xl"
        >
          {C.title}
        </h1>
        <p className="mt-2.5 text-sm text-muted md:mt-3 md:text-[15px]">{C.lead}</p>

        <p role="status" className="sr-only">
          {removedMessage}
        </p>

        <div ref={resultsRef} tabIndex={-1} className="mt-8 focus:outline-none md:mt-10">
          <ProductGrid
            withFavorites
            listings={listings}
            isLoading={isLoading}
            loadingLabel={C.loading}
            error={error}
            isStale={isStale}
            onRetry={retry}
            onFavoriteClick={handleFavoriteClick}
            emptyTitle={C.emptyTitle}
            emptyDescription={C.emptyDescription}
            emptyAction={
              <ButtonLink to={PATHS.marketplace} variant="secondary">
                {C.emptyAction}
              </ButtonLink>
            }
          />
          {/* Favorites on one page need no footer. */}
          {!isLoading && !error && (hasMore || isLoadingMore || loadMoreError !== null || listings.length > MARKETPLACE_PAGE_SIZE) && (
            <LoadMore
              shownCount={listings.length}
              hasMore={hasMore}
              isLoading={isLoadingMore}
              isPaused={false}
              isSearch={false}
              error={loadMoreError}
              onLoadMore={() => {
                focusFirstNewCard()
                loadMore()
              }}
            />
          )}
        </div>
      </Container>
    </div>
  )
}

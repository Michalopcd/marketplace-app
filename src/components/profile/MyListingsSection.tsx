import { useId, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLoadMore } from '../../hooks/useLoadMore'
import { useMyListings } from '../../hooks/useMyListings'
import type { UserId } from '../../types/user'
import { cn } from '../../utils/cn'
import { editListingPath, PATHS } from '../../utils/paths'
import { PlusIcon } from '../icons/icons'
import { SoldToggle } from '../product-details/SoldToggle'
import { ProductGrid } from '../product/ProductGrid'
import { Button } from '../ui/Button'
import { compactActionClassName } from '../ui/buttonStyles'
import { ButtonLink } from '../ui/ButtonLink'
import { PROFILE_CONTENT } from './profileContent'

const C = PROFILE_CONTENT.listings

/** `?pokaz=sprzedane` keeps the chosen group on reload and Back; switching drops `?page=`. */
export const SHOW_PARAM = 'pokaz'
export const SHOW_SOLD = 'sprzedane'

/**
 * "Moje ogłoszenia" (Issue #57): the user's listings live from Firestore, split
 * into active and sold, with the Sprint 4 sold toggle and "Edytuj" under every
 * card and "load more" pagination shared with MARKETPLACE.
 */
export function MyListingsSection({ uid }: { uid: UserId }) {
  const titleId = useId()
  const { listings, isLoading, error, isStale, retry } = useMyListings(uid)
  const [searchParams, setSearchParams] = useSearchParams()
  const showSold = searchParams.get(SHOW_PARAM) === SHOW_SOLD

  const active = listings.filter((listing) => !listing.isSold)
  const sold = listings.filter((listing) => listing.isSold)
  const { visibleItems, shownCount, totalCount, hasMore, loadMore } = useLoadMore(showSold ? sold : active)

  const show = (soldGroup: boolean) => {
    if (soldGroup === showSold) return
    setSearchParams(soldGroup ? { [SHOW_PARAM]: SHOW_SOLD } : {})
  }

  const isReady = !isLoading && !error

  // After a status change the card leaves this group and its button disappears:
  // keep keyboard focus in the section, on the (updated) count of the current group.
  const groupButtonsRef = useRef<Record<string, HTMLButtonElement | null>>({})
  const focusCurrentGroup = () => groupButtonsRef.current[String(showSold)]?.focus()

  return (
    <section aria-labelledby={titleId} className="mt-8 md:mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h2 id={titleId} className="text-xl font-bold">
            {C.title}
          </h2>
          {isReady && (
            <div
              role="group"
              aria-label={C.filterLabel}
              className="mt-3.5 inline-flex rounded-full border border-line bg-white p-1"
            >
              {[false, true].map((isSoldGroup) => (
                <button
                  key={String(isSoldGroup)}
                  ref={(button) => {
                    groupButtonsRef.current[String(isSoldGroup)] = button
                  }}
                  type="button"
                  aria-pressed={showSold === isSoldGroup}
                  onClick={() => show(isSoldGroup)}
                  className={cn(
                    'min-h-11 rounded-full px-4 text-sm font-bold transition-colors duration-200',
                    showSold === isSoldGroup ? 'bg-forest text-white' : 'text-muted hover:text-forest',
                  )}
                >
                  {isSoldGroup ? C.sold : C.active}{' '}
                  <span className="font-semibold opacity-80">({isSoldGroup ? sold.length : active.length})</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <ButtonLink to={PATHS.createListing} variant="secondary" size="sm">
          <PlusIcon />
          {C.add}
        </ButtonLink>
      </div>

      <div className="mt-5">
        <ProductGrid
          listings={visibleItems}
          isLoading={isLoading}
          error={error}
          isStale={isStale}
          onRetry={retry}
          skeletonCount={4}
          threeOnTablet
          emptyTitle={showSold ? C.emptySoldTitle : C.emptyTitle}
          emptyDescription={showSold ? C.emptySoldDescription : C.emptyDescription}
          emptyAction={
            showSold ? undefined : <ButtonLink to={PATHS.createListing}>{C.emptyAction}</ButtonLink>
          }
          renderActions={(listing) => (
            // One wrapping row as in the mockup; a status error (role=alert) takes its own line.
            <div className="flex flex-wrap items-center gap-x-4 [&_[role=alert]]:basis-full">
              <Link to={editListingPath(listing.id)} aria-label={C.editLabel(listing.title)} className={cn(compactActionClassName, 'min-w-11')}>
                {C.edit}
              </Link>
              {/* Sprint 4 status change; the live list then moves the card to the other group. */}
              <SoldToggle listing={listing} compact nameWithTitle onChanged={focusCurrentGroup} />
            </div>
          )}
        />
      </div>

      {isReady && hasMore && (
        <div className="mt-7 flex justify-center">
          <Button variant="secondary" onClick={loadMore}>
            {C.loadMore(totalCount - shownCount)}
          </Button>
        </div>
      )}
    </section>
  )
}

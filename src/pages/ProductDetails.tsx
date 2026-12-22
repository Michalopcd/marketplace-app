import { useId } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ArrowLeftIcon, SearchIcon } from '../components/icons/icons'
import { BuyNowButton } from '../components/product-details/BuyNowButton'
import { ContactSellerButton } from '../components/product-details/ContactSellerButton'
import { FavoriteButton } from '../components/product-details/FavoriteButton'
import { Gallery } from '../components/product-details/Gallery'
import { OwnerActions } from '../components/product-details/OwnerActions'
import { ProductDetailsSkeleton } from '../components/product-details/ProductDetailsSkeleton'
import {
  PRODUCT_DETAILS,
  addedOn,
  sizeLabel,
} from '../components/product-details/productDetailsContent'
import { SellerCard } from '../components/product-details/SellerCard'
import { Badge } from '../components/ui/Badge'
import { ButtonLink } from '../components/ui/ButtonLink'
import { Container } from '../components/ui/Container'
import { EmptyState } from '../components/ui/EmptyState'
import { StaleDataNotice } from '../components/ui/StaleDataNotice'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { useAuth } from '../hooks/useAuth'
import { useListing } from '../hooks/useListing'
import { useSeller } from '../hooks/useSeller'
import { useFavoriteToggle } from '../hooks/useFavoriteToggle'
import type { Listing } from '../types/listing'
import { APP_NAME, CATEGORY_LABELS, CONDITION_LABELS, FASHION_SUBCATEGORY_LABELS } from '../utils/constants'
import { formatDate, formatPrice } from '../utils/formatting'
import { marketplacePath, PATHS } from '../utils/paths'
import { getReturnTo, isReturnToResults } from '../utils/returnLocation'

function categoryLine({ category, subcategory }: Listing): string {
  const label = CATEGORY_LABELS[category]
  return subcategory ? `${label} · ${FASHION_SUBCATEGORY_LABELS[subcategory]}` : label
}

/** The breadcrumb's category step, labelled like the navigation ("Kobiety", "Dom"). */
function categoryCrumb({ category, subcategory }: Listing): { label: string; to: string } {
  if (category === 'fashion' && subcategory) {
    return {
      label: FASHION_SUBCATEGORY_LABELS[subcategory],
      to: marketplacePath({ category, subcategory }),
    }
  }
  return {
    label: CATEGORY_LABELS[category],
    to: category === 'fashion' ? `${PATHS.marketplace}?category=fashion` : marketplacePath({ category }),
  }
}

function Breadcrumb({ listing }: { listing: Listing }) {
  const crumb = categoryCrumb(listing)
  // 44 px tap targets (Issue #77); the list's negative margin keeps the row's spacing.
  const linkClassName =
    'inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-3 hover:text-forest'

  return (
    <nav aria-label={PRODUCT_DETAILS.breadcrumbLabel} className="max-md:hidden">
      <ol className="-my-3.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <li>
          <Link to={PATHS.marketplace} className={linkClassName}>
            {PRODUCT_DETAILS.marketplace}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li>
          <Link to={crumb.to} className={linkClassName}>
            {crumb.label}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li aria-current="page" className="min-w-0 font-semibold text-ink [overflow-wrap:anywhere]">
          {listing.title}
        </li>
      </ol>
    </nav>
  )
}

function ProductView({ listing, isOwner }: { listing: Listing; isOwner: boolean }) {
  const favorite = useFavoriteToggle(listing.id)
  const seller = useSeller(listing.userId)
  const descriptionId = useId()
  const soldNoteId = useId()

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-14">
      <Gallery
        images={listing.images}
        title={listing.title}
        overlay={
          listing.isSold && (
            <Badge variant="muted" className="absolute top-3.5 left-3.5">
              {PRODUCT_DETAILS.sold}
            </Badge>
          )
        }
      />

      <div className="min-w-0 lg:sticky lg:top-6">
        <p className="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">
          {categoryLine(listing)}
        </p>
        <h1 className="mt-2 font-display text-[32px] leading-[1.05] tracking-[-0.025em] text-balance [overflow-wrap:anywhere] md:text-[44px]">
          {listing.title}
        </h1>
        <p className="mt-3.5 text-2xl font-bold md:text-[28px]">{formatPrice(listing.price)}</p>

        <ul className="mt-4.5 flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <li>
            <Badge>{CONDITION_LABELS[listing.condition]}</Badge>
          </li>
          {listing.size && (
            <li>
              <Badge variant="neutral" className="ring-1 ring-field ring-inset">
                {sizeLabel(listing.size)}
              </Badge>
            </li>
          )}
          <li className="text-xs text-muted">{addedOn(formatDate(listing.createdAt))}</li>
        </ul>

        {/* The owner manages the listing instead of buying it (Issue #40, Makiety C). */}
        {isOwner ? (
          <OwnerActions listing={listing} />
        ) : (
          // Main action first ("Kup teraz"), then contact, then favorites (mockup v3).
          <div className="mt-7 grid gap-2.5">
            {listing.isSold ? (
              <>
                <BuyNowButton disabledReasonId={soldNoteId} />
                <p id={soldNoteId} className="bg-surface px-3.5 py-3 text-[13px]">
                  {PRODUCT_DETAILS.soldNote}
                </p>
              </>
            ) : (
              <>
                <BuyNowButton />
                <ContactSellerButton />
              </>
            )}
            {/* Saved in Firestore; a guest goes to LOGIN and comes back (Issue #58, D2). */}
            <FavoriteButton
              isFavorite={favorite.isFavorite}
              onToggle={favorite.toggle}
              isPending={favorite.isPending}
              error={favorite.error}
              onRetry={favorite.onRetry}
            />
          </div>
        )}

        <section aria-labelledby={descriptionId} className="mt-8 border-t border-line pt-6">
          <h2
            id={descriptionId}
            className="mb-3 text-[11px] font-bold tracking-[0.14em] text-moss uppercase"
          >
            {PRODUCT_DETAILS.description}
          </h2>
          <p className="max-w-[60ch] text-[15px] leading-[1.7] whitespace-pre-line [overflow-wrap:anywhere]">
            {listing.description}
          </p>
        </section>

        <SellerCard {...seller} />
      </div>
    </div>
  )
}

/** PRODUCT DETAILS (`/product/:id`, Issue #14): gallery, details, seller, favorites. */
export function ProductDetails() {
  const { id } = useParams()
  const { listing, isLoading, error, firestoreError, isStale, retry, isNotFound } = useListing(id)
  const { user } = useAuth()
  // A read that failed is not a missing listing (only the owner of a
  // Firestore listing could tell, and only after it loads).
  const loadError = error ?? firestoreError
  const { state } = useLocation()
  const returnTo = getReturnTo(state)

  return (
    <Container className="pb-[62px] md:pb-[94px]">
      {listing && <title>{`${listing.title} – ${APP_NAME}`}</title>}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 pt-2.5 pb-3 md:pt-5 md:pb-6">
        <Link
          to={returnTo}
          className="inline-flex min-h-11 items-center gap-2 text-[13px] font-bold text-forest hover:underline hover:underline-offset-4"
        >
          <ArrowLeftIcon />
          {isReturnToResults(returnTo) ? PRODUCT_DETAILS.backToResults : PRODUCT_DETAILS.back}
        </Link>
        {listing && <Breadcrumb listing={listing} />}
      </div>

      {isStale && listing !== null && !isLoading && <StaleDataNotice />}

      {isLoading ? (
        <ProductDetailsSkeleton />
      ) : loadError ? (
        <>
          <h1 className="sr-only">{PRODUCT_DETAILS.loadErrorTitle}</h1>
          <ErrorMessage message={loadError} onRetry={retry} />
        </>
      ) : isNotFound || !listing ? (
        <EmptyState
          headingLevel="h1"
          icon={<SearchIcon size={30} />}
          title={PRODUCT_DETAILS.notFoundTitle}
          description={PRODUCT_DETAILS.notFoundDescription}
          action={
            <ButtonLink to={PATHS.marketplace} variant="secondary">
              {PRODUCT_DETAILS.toMarketplace}
            </ButtonLink>
          }
        />
      ) : (
        // Keyed by listing: another product starts fresh (gallery photo, announcements, notes).
        <ProductView
          key={listing.id}
          listing={listing}
          isOwner={user !== null && user.uid === listing.userId}
        />
      )}
    </Container>
  )
}

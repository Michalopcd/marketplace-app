import { useCallback, useId } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeftIcon, SearchIcon } from '../components/icons/icons'
import { DeleteListingDialog } from '../components/listing-form/DeleteListingDialog'
import { buildImageChanges, existingToImageFile } from '../components/listing-form/imageChanges'
import { ListingForm, type ListingFormData } from '../components/listing-form/ListingForm'
import { EDIT_LISTING_CONTENT as C } from '../components/listing-form/listingFormContent'
import { PRODUCT_DETAILS } from '../components/product-details/productDetailsContent'
import { SoldToggle } from '../components/product-details/SoldToggle'
import { ButtonLink } from '../components/ui/ButtonLink'
import { Container } from '../components/ui/Container'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { PageLoader } from '../components/ui/PageLoader'
import { useAuth } from '../hooks/useAuth'
import { useLeaveAfterDelete } from '../hooks/useLeaveAfterDelete'
import { useListing } from '../hooks/useListing'
import { useMountedRef } from '../hooks/useMountedRef'
import { usePreventUnload } from '../hooks/usePreventUnload'
import { useUpdateListing } from '../hooks/useUpdateListing'
import { useAppSelector } from '../redux/hooks'
import { selectFirestoreListing } from '../redux/slices/listingsSlice'
import type { Listing } from '../types/listing'
import { APP_NAME } from '../utils/constants'
import { formatDate } from '../utils/formatting'
import type { ListingFormInput } from '../utils/listingSchemas'
import { PATHS, productPath } from '../utils/paths'

/** The form's price field is text in the Polish format: 349 → "349", 49.9 → "49,90". */
function priceText(price: number): string {
  return Number.isInteger(price) ? String(price) : price.toFixed(2).replace('.', ',')
}

function initialValues(listing: Listing): Partial<ListingFormInput> {
  return {
    title: listing.title,
    description: listing.description,
    price: priceText(listing.price),
    category: listing.category,
    condition: listing.condition,
    subcategory: listing.subcategory ?? '',
    size: listing.size ?? '',
  }
}

/** The form with the owner's side cards: status and deletion (Makiety C). */
function EditView({ listing }: { listing: Listing }) {
  const navigate = useNavigate()
  const mountedRef = useMountedRef()
  const leaveAfterDelete = useLeaveAfterDelete()
  const { execute, isLoading, progress, error } = useUpdateListing()
  const statusHeadingId = useId()
  const deleteHeadingId = useId()

  usePreventUnload(isLoading)

  const handleSubmit = useCallback(
    async (data: ListingFormData) => {
      // Photos in the form's order; the service checks them against the
      // stored document, so a stale list is rejected instead of saved.
      const changes = buildImageChanges(data.images, listing.images)

      const updated = await execute(
        listing.id,
        {
          title: data.values.title,
          description: data.values.description,
          price: data.values.price,
          category: data.values.category,
          condition: data.values.condition,
          subcategory: data.values.subcategory,
          size: data.values.size,
        },
        changes,
      )

      // The save finishes even if the user moved on; don't pull them back.
      if (mountedRef.current) {
        navigate(productPath(updated.id))
      }
    },
    [listing.id, listing.images, execute, navigate, mountedRef],
  )

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-10">
      <div>
        <ListingForm
          isEdit
          onSubmit={handleSubmit}
          isSubmitting={isLoading}
          serverError={error ? C.saveError(error) : null}
          initialValues={initialValues(listing)}
          initialImages={listing.images.map(existingToImageFile)}
          footer={
            <ButtonLink to={productPath(listing.id)} variant="secondary" fullWidth>
              {C.cancel}
            </ButtonLink>
          }
        />

        {isLoading && (
          <div className="mt-6">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span>{C.uploading}</span>
              <span className="font-semibold tabular-nums">{progress}%</span>
            </div>
            <div
              role="progressbar"
              aria-label={C.progressLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="mt-2 h-2 overflow-hidden rounded-full bg-sage"
            >
              <div
                className="h-full rounded-full bg-forest transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted">{C.savingHint}</p>
            <p role="status" className="sr-only">
              {C.saving(progress)}
            </p>
          </div>
        )}
      </div>

      <aside className="grid gap-4 lg:sticky lg:top-6">
        <section
          aria-labelledby={statusHeadingId}
          className="rounded-2xl border border-line bg-white p-5 md:p-7"
        >
          <h2 id={statusHeadingId} className="text-lg font-extrabold">
            {C.statusHeading}
          </h2>
          <p role="status" className="mt-1.5 mb-4 text-sm text-muted">
            {listing.isSold ? C.statusSold : C.statusActive(formatDate(listing.createdAt))}
          </p>
          {/* Locked while saving: a status change or a deletion racing the
              save could leave stale data in the store or photos in Storage. */}
          <SoldToggle listing={listing} disabled={isLoading} />
        </section>

        <section
          aria-labelledby={deleteHeadingId}
          className="rounded-2xl border border-line bg-white p-5 md:p-7"
        >
          <h2 id={deleteHeadingId} className="text-lg font-extrabold">
            {C.deleteHeading}
          </h2>
          <p className="mt-1.5 mb-4 text-sm text-muted">{C.deleteNote}</p>
          <DeleteListingDialog
            listing={listing}
            onDeleted={leaveAfterDelete}
            fullWidth
            disabled={isLoading}
          />
        </section>
      </aside>
    </div>
  )
}

/**
 * EDIT LISTING (`/listing/:id/edit`, Issue #40), behind ProtectedRoute.
 * Only the owner of a listing stored in Firestore gets the form; another
 * user, a missing listing and sample data all see the same "Nie znaleziono"
 * (P4), so the page doesn't reveal whose listing it is. The Firestore Rules
 * enforce the same on every write.
 */
export function EditListing() {
  const { id } = useParams()
  const { user } = useAuth()
  const { listing, isLoading, error, firestoreError, retry } = useListing(id)
  const isStoredListing = useAppSelector(
    (state) => id !== undefined && selectFirestoreListing(state, id) !== null,
  )

  const loadError = error ?? firestoreError
  const editable =
    listing !== null && isStoredListing && user !== null && user.uid === listing.userId

  return (
    <div className="bg-cream">
      <title>{`${C.pageTitle} – ${APP_NAME}`}</title>
      <Container className="pt-2.5 pb-16 md:pt-5 md:pb-20">
        {editable && (
          <Link
            to={productPath(listing.id)}
            className="inline-flex min-h-11 items-center gap-2 text-[13px] font-bold text-forest hover:underline hover:underline-offset-4"
          >
            <ArrowLeftIcon />
            {C.back}
          </Link>
        )}

        <div className="mt-3 md:mt-4">
          {isLoading ? (
            <PageLoader label={C.loading} />
          ) : loadError ? (
            <>
              <h1 className="sr-only">{C.loadErrorTitle}</h1>
              <ErrorMessage message={loadError} onRetry={retry} />
            </>
          ) : editable ? (
            // Keyed by listing: the form takes its starting values once, so a
            // status change on this page never resets what the user typed.
            <EditView key={listing.id} listing={listing} />
          ) : (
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
          )}
        </div>
      </Container>
    </div>
  )
}

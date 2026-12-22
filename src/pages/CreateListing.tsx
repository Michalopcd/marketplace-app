import { useCallback, useEffect, useId, useRef } from 'react'
import { useBlocker, useNavigate } from 'react-router'
import { ProfileRepairNotice } from '../components/account/ProfileRepairNotice'
import { AlertIcon } from '../components/icons/icons'
import { buildImageChanges } from '../components/listing-form/imageChanges'
import { ListingForm, type ListingFormData } from '../components/listing-form/ListingForm'
import { Button } from '../components/ui/Button'
import { Container } from '../components/ui/Container'
import { PageLoader } from '../components/ui/PageLoader'
import { useAuth } from '../hooks/useAuth'
import { useCreateListing } from '../hooks/useCreateListing'
import { usePreventUnload } from '../hooks/usePreventUnload'
import { useToast } from '../hooks/useToast'
import { LISTING_FORM_CONTENT } from '../components/listing-form/listingFormContent'
import { APP_NAME } from '../utils/constants'
import { productPath } from '../utils/paths'

const PAGE_TITLE = `Dodaj ogłoszenie – ${APP_NAME}`

export function CreateListing() {
  const { user, profileStatus } = useAuth()
  const navigate = useNavigate()
  const showToast = useToast()
  const {
    execute,
    cancel,
    isAvailable,
    isLoading,
    stage,
    isCancelling,
    progress,
    error,
    cancelNotice,
  } = useCreateListing()

  const navigatingRef = useRef(false)

  const blocker = useBlocker(() => isLoading && !navigatingRef.current)

  const dialogTitleId = useId()
  const dialogDescId = useId()
  const triggerRef = useRef<Element | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (blocker.state === 'blocked') {
      triggerRef.current = document.activeElement
      dialogRef.current?.focus()
    } else if (blocker.state === 'unblocked' && triggerRef.current instanceof HTMLElement) {
      triggerRef.current.focus()
      triggerRef.current = null
    }
  }, [blocker.state])

  useEffect(() => {
    if (blocker.state !== 'blocked') return

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && blocker.state === 'blocked') {
        blocker.reset()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [blocker])

  usePreventUnload(isLoading)

  const handleSubmit = useCallback(
    async (data: ListingFormData) => {
      if (!user) return

      const { added } = buildImageChanges(data.images, [])

      const listing = await execute(
        {
          userId: user.uid,
          title: data.values.title,
          description: data.values.description,
          price: data.values.price,
          category: data.values.category,
          condition: data.values.condition,
          subcategory: data.values.subcategory,
          size: data.values.size,
        },
        added,
      )

      // Cancelled: the form keeps its data and the page shows `cancelNotice`.
      if (!listing) return

      navigatingRef.current = true
      showToast({ message: LISTING_FORM_CONTENT.createdToast })
      navigate(productPath(listing.id), { replace: true })
    },
    [user, execute, navigate, showToast],
  )

  if (!user) return null

  const showRepair =
    profileStatus === 'error' || profileStatus === 'missing' || profileStatus === 'repairing'

  const progressLabel = isCancelling
    ? 'Anulowanie publikacji i usuwanie przesłanych zdjęć…'
    : stage === 'saving'
      ? 'Zapisywanie ogłoszenia…'
      : 'Przesyłanie zdjęć…'

  return (
    <div className="bg-cream">
      <title>{PAGE_TITLE}</title>
      <Container className="py-10 md:pt-18 md:pb-20">
        <div className="mx-auto max-w-[720px]">
          {!isAvailable && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-sun bg-sun/20 p-4 md:mt-8 md:px-5 md:py-5"
            >
              <div className="flex items-start gap-2.5 md:gap-3">
                <AlertIcon className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-relaxed">
                    Dodawanie ogłoszeń jest teraz niedostępne
                  </p>
                  <p className="mt-1 text-sm leading-relaxed">
                    Aplikacja nie jest połączona z bazą ogłoszeń. W tej wersji ogłoszenia można
                    zapisywać tylko w lokalnym środowisku testowym (emulatory Firebase).
                  </p>
                </div>
              </div>
            </div>
          )}

          {isAvailable && profileStatus === 'checking' && (
            <PageLoader label="Sprawdzanie profilu…" />
          )}

          {isAvailable && showRepair && <ProfileRepairNotice />}

          {isAvailable && profileStatus === 'ready' && (
            <>
              {cancelNotice && !isLoading && (
                <div
                  role="status"
                  className={`mb-6 flex items-start gap-2.5 rounded-xl border p-4 md:mb-8 md:px-5 ${
                    cancelNotice.cleanupFailed ? 'border-sun bg-sun/20' : 'border-line bg-white'
                  }`}
                >
                  {cancelNotice.cleanupFailed && <AlertIcon className="mt-0.5 shrink-0" />}
                  <div className="min-w-0 flex-1 text-sm leading-relaxed">
                    <p className="font-semibold">{cancelNotice.message}</p>
                    <p className="mt-1">
                      {cancelNotice.cleanupFailed
                        ? 'Ogłoszenie nie zostało opublikowane. Dane formularza są zachowane – możesz spróbować ponownie.'
                        : 'Ogłoszenie nie zostało opublikowane, a przesłane zdjęcia usunięto. Dane formularza są zachowane – możesz opublikować je ponownie.'}
                    </p>
                  </div>
                </div>
              )}

              <ListingForm
                onSubmit={handleSubmit}
                isSubmitting={isLoading}
                serverError={error}
              />

              {isLoading && (
                <div className="mt-6">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span>{progressLabel}</span>
                    <span className="font-semibold tabular-nums">{progress}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Postęp publikacji"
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
                  <p role="status" className="sr-only">
                    {isCancelling ? progressLabel : `Publikowanie: ${progress}%`}
                  </p>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted">
                      {stage === 'saving'
                        ? 'Zapis ogłoszenia trwa – nie można go już anulować.'
                        : isCancelling
                          ? 'Nic nie zostanie opublikowane.'
                          : 'Możesz anulować – przesłane zdjęcia zostaną usunięte.'}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={cancel}
                      disabled={stage !== 'uploading'}
                      isLoading={isCancelling}
                      className="w-full sm:w-auto"
                    >
                      {isCancelling ? 'Anulowanie…' : 'Anuluj publikację'}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          {blocker.state === 'blocked' && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50"
              onClick={() => { if (blocker.state === 'blocked') blocker.reset() }}
              onKeyDown={(e) => { if (e.key === 'Escape' && blocker.state === 'blocked') blocker.reset() }}
            >
              <div
                ref={dialogRef}
                role="alertdialog"
                aria-labelledby={dialogTitleId}
                aria-describedby={dialogDescId}
                aria-modal="true"
                tabIndex={-1}
                className="mx-4 max-w-sm rounded-xl bg-white p-6 shadow-xl outline-none"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <h2 id={dialogTitleId} className="text-lg font-bold">
                  Przerwać publikację?
                </h2>
                <p id={dialogDescId} className="mt-2 text-sm text-muted">
                  {stage === 'saving'
                    ? 'Ogłoszenie jest właśnie zapisywane. Jeśli opuścisz stronę, i tak zostanie opublikowane.'
                    : 'Trwa przesyłanie zdjęć. Jeśli opuścisz stronę, publikacja zostanie anulowana, a przesłane zdjęcia usunięte.'}
                </p>
                <div className="mt-5 flex gap-3">
                  <button
                    type="button"
                    onClick={() => blocker.reset()}
                    className="flex-1 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-forest-dark"
                  >
                    Kontynuuj
                  </button>
                  <button
                    type="button"
                    onClick={() => blocker.proceed()}
                    className="flex-1 rounded-lg border border-line px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-surface"
                  >
                    Opuść
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Container>
    </div>
  )
}

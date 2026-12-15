import { useEffect, useId, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react'
import { useDeleteListing, type DeleteListingOutcome } from '../../hooks/useDeleteListing'
import type { Listing } from '../../types/listing'
import { AlertIcon, TrashIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { DELETE_LISTING_CONTENT as C } from './listingFormContent'

interface DeleteListingDialogProps {
  listing: Listing
  /**
   * Runs once the listing is deleted, before it leaves the store; the page
   * navigates away here. A partial deletion (photos left in Storage) counts
   * as deleted too (section 4.3).
   */
  onDeleted: (outcome: DeleteListingOutcome) => void | Promise<void>
  /** Stretch the trigger to its container (owner card, edit page side card). */
  fullWidth?: boolean
  /** E.g. while the edit page saves the listing. */
  disabled?: boolean
}

/**
 * "Usuń ogłoszenie" button and its confirmation (Issue #40, D10, Makiety C).
 *
 * A modal <dialog>: `showModal()` makes the rest of the page inert and traps
 * focus; focus starts on "Anuluj" and returns to the trigger on close. Escape
 * and the backdrop close it, except while the deletion is running: it can't
 * be stopped half-way, so the dialog never pretends it can. On phones it is
 * a sheet at the bottom of the screen.
 */
export function DeleteListingDialog({
  listing,
  onDeleted,
  fullWidth = false,
  disabled = false,
}: DeleteListingDialogProps) {
  const { execute, isLoading, error, reset } = useDeleteListing()
  const [isOpen, setIsOpen] = useState(false)

  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)

  const headingId = useId()
  const descriptionId = useId()
  const errorId = useId()

  const open = () => {
    reset()
    dialogRef.current?.showModal()
    setIsOpen(true)
  }

  const close = () => {
    if (isLoading) return
    dialogRef.current?.close()
  }

  const handleClose = () => {
    setIsOpen(false)
    reset()
    triggerRef.current?.focus()
  }

  // Escape fires `cancel`; ignore it while the deletion runs.
  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    if (isLoading) event.preventDefault()
  }

  // The dialog box fills its own area, so a click on the dialog itself hits the backdrop.
  const closeOnBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close()
  }

  const confirm = async () => {
    try {
      await execute(listing, { onDeleted })
    } catch {
      // The hook keeps the message in `error`; the dialog stays open for a retry.
    }
  }

  // Start on the safe choice; while deleting, the disabled buttons would drop
  // focus, so it goes to the status line; after an error, to "Spróbuj ponownie".
  useEffect(() => {
    if (!isOpen) return
    if (isLoading) statusRef.current?.focus()
    else if (error) confirmRef.current?.focus()
    else cancelRef.current?.focus()
  }, [isOpen, isLoading, error])

  return (
    <>
      <Button
        ref={triggerRef}
        variant="danger"
        fullWidth={fullWidth}
        disabled={disabled}
        onClick={open}
        aria-haspopup="dialog"
      >
        <TrashIcon />
        {C.trigger}
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        aria-describedby={error ? `${descriptionId} ${errorId}` : descriptionId}
        onClose={handleClose}
        onCancel={handleCancel}
        onClick={closeOnBackdrop}
        className="m-auto w-[min(440px,calc(100%-32px))] max-w-none rounded-2xl bg-white p-0 text-ink shadow-xl backdrop:bg-ink/45 max-md:mb-0 max-md:w-full max-md:rounded-b-none"
      >
        {isOpen && (
          <div className="p-7 max-md:px-5 max-md:pt-6 max-md:pb-[max(20px,env(safe-area-inset-bottom))]">
            <h2 id={headingId} className="font-display text-[28px] leading-[1.1]">
              {C.heading}
            </h2>
            <p id={descriptionId} className="mt-3 text-sm leading-[1.55]">
              {C.description(listing.title)}
            </p>

            <p
              ref={statusRef}
              role="status"
              tabIndex={-1}
              className="mt-4 text-[13px] font-semibold text-muted outline-none empty:hidden"
            >
              {isLoading ? C.deletingStatus : ''}
            </p>

            {error && !isLoading && (
              <div
                id={errorId}
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-r-lg border-l-[3px] border-danger bg-danger/8 px-4 py-3"
              >
                <AlertIcon className="mt-0.5 shrink-0 text-danger" />
                <p className="text-sm leading-relaxed">{C.error(error)}</p>
              </div>
            )}

            {/* Phones: the destructive action on top, "Anuluj" below (mobile mockup). */}
            <div className="mt-6 flex justify-end gap-3 max-md:flex-col-reverse">
              <Button
                ref={cancelRef}
                variant="secondary"
                onClick={close}
                disabled={isLoading}
                className="max-md:w-full"
              >
                {C.cancel}
              </Button>
              <Button
                ref={confirmRef}
                variant="dangerSolid"
                onClick={confirm}
                isLoading={isLoading}
                className="max-md:w-full"
              >
                {!isLoading && <TrashIcon />}
                {isLoading ? C.deleting : error ? C.retry : C.confirm}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}

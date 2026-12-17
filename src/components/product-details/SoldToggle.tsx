import { useEffect, useId, useRef } from 'react'
import { useToggleSold } from '../../hooks/useToggleSold'
import type { Listing } from '../../types/listing'
import { AlertIcon, TagIcon, UndoIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { compactActionClassName, type ButtonVariant } from '../ui/buttonStyles'
import { OWNER_ACTIONS as C } from './productDetailsContent'

interface SoldToggleProps {
  listing: Listing
  variant?: ButtonVariant
  /** E.g. while the edit page saves the listing. */
  disabled?: boolean
  /**
   * Adds the listing's title to the accessible name, where several toggles share
   * a page ("Moje ogłoszenia", Issue #57): "Oznacz jako sprzedane: Lampa".
   */
  nameWithTitle?: boolean
  /** An underlined text action without an icon, for a row under a card (Issue #57). */
  compact?: boolean
  /**
   * Called after a successful change, e.g. to move focus when the list then
   * removes this button ("Moje ogłoszenia" moves the card to the other group).
   */
  onChanged?: () => void
}

/**
 * "Oznacz jako sprzedane" / "Przywróć do sprzedaży" (D9, P6) with its error
 * right under the button. Used in the owner card and on the edit page.
 */
export function SoldToggle({
  listing,
  variant = 'secondary',
  disabled = false,
  nameWithTitle = false,
  compact = false,
  onChanged,
}: SoldToggleProps) {
  const { execute, isLoading, error } = useToggleSold()
  const errorId = useId()

  // The button can move (the owner card puts it first when sold) and is
  // disabled while saving: give focus back once the request has ended.
  const buttonRef = useRef<HTMLButtonElement>(null)
  const refocusRef = useRef(false)

  useEffect(() => {
    if (!refocusRef.current || isLoading) return
    refocusRef.current = false
    buttonRef.current?.focus()
  }, [listing.isSold, isLoading])

  const toggle = async () => {
    // With `onChanged` the caller decides where focus goes after a success.
    refocusRef.current = !onChanged
    try {
      await execute(listing)
      onChanged?.()
    } catch {
      refocusRef.current = true
      // The hook keeps the message in `error`, shown below.
    }
  }

  const label = isLoading
    ? listing.isSold ? C.markingAvailable : C.markingSold
    : listing.isSold ? C.markAvailable : C.markSold

  const accessibleName = nameWithTitle ? `${label}: ${listing.title}` : undefined

  return (
    <div className={compact ? 'contents' : 'grid gap-2'}>
      {compact ? (
        <button
          ref={buttonRef}
          type="button"
          aria-label={accessibleName}
          onClick={toggle}
          disabled={disabled || isLoading}
          aria-describedby={error ? errorId : undefined}
          // Shares one row with the edit link; a narrow card wraps the text, not the row (mockup).
          className={`${compactActionClassName} min-w-0 flex-1 basis-0 text-left`}
        >
          {label}
        </button>
      ) : (
        <Button
          ref={buttonRef}
          variant={variant}
          aria-label={accessibleName}
          onClick={toggle}
          isLoading={isLoading}
          disabled={disabled}
          aria-describedby={error ? errorId : undefined}
          fullWidth
        >
          {!isLoading && (listing.isSold ? <UndoIcon /> : <TagIcon />)}
          {label}
        </Button>
      )}

      {error && (
        <div
          id={errorId}
          role="alert"
          className="flex items-start gap-2 text-[13px] font-semibold text-danger"
        >
          <AlertIcon size={18} className="mt-px shrink-0" />
          <p>{`${C.statusError} ${error}`}</p>
        </div>
      )}
    </div>
  )
}

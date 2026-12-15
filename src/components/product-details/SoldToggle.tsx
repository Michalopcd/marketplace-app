import { useEffect, useId, useRef } from 'react'
import { useToggleSold } from '../../hooks/useToggleSold'
import type { Listing } from '../../types/listing'
import { AlertIcon, TagIcon, UndoIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import type { ButtonVariant } from '../ui/buttonStyles'
import { OWNER_ACTIONS as C } from './productDetailsContent'

interface SoldToggleProps {
  listing: Listing
  variant?: ButtonVariant
  /** E.g. while the edit page saves the listing. */
  disabled?: boolean
}

/**
 * "Oznacz jako sprzedane" / "Przywróć do sprzedaży" (D9, P6) with its error
 * right under the button. Used in the owner card and on the edit page.
 */
export function SoldToggle({ listing, variant = 'secondary', disabled = false }: SoldToggleProps) {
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
    refocusRef.current = true
    try {
      await execute(listing)
    } catch {
      // The hook keeps the message in `error`, shown below.
    }
  }

  const label = isLoading
    ? listing.isSold ? C.markingAvailable : C.markingSold
    : listing.isSold ? C.markAvailable : C.markSold

  return (
    <div className="grid gap-2">
      <Button
        ref={buttonRef}
        variant={variant}
        onClick={toggle}
        isLoading={isLoading}
        disabled={disabled}
        aria-describedby={error ? errorId : undefined}
        fullWidth
      >
        {!isLoading && (listing.isSold ? <UndoIcon /> : <TagIcon />)}
        {label}
      </Button>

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

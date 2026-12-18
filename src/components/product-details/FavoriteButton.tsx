import { useState } from 'react'
import { HeartIcon } from '../icons/HeartIcon'
import { Button } from '../ui/Button'
import { PRODUCT_DETAILS } from './productDetailsContent'

interface FavoriteButtonProps {
  isFavorite: boolean
  onToggle: () => void
  /** Saving in Firestore (Issue #58): `aria-busy`, the button stays focusable. */
  isPending?: boolean
  /** A Polish message shown instead of the success one (failed save or load). */
  error?: string | null
  /** Shows "Spróbuj ponownie" next to the error (the favorites could not be loaded). */
  onRetry?: () => void
}

/**
 * One toggle button with one heart (mockup v2): "Dodaj do ulubionych" ↔ "Usuń z
 * ulubionych", `aria-pressed` and a polite announcement after each toggle.
 */
export function FavoriteButton({ isFavorite, onToggle, isPending = false, error = null, onRetry }: FavoriteButtonProps) {
  // `awaiting`: the state before the user's click, until that click has an outcome.
  // The outcome is read once the save has ended (not pending): a change shows a
  // success; no change (guest, ignored click, rollback) shows nothing. Any later
  // change of `isFavorite` (Firestore sync, another device) clears the message.
  const [awaiting, setAwaiting] = useState<boolean | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [shownFavorite, setShownFavorite] = useState(isFavorite)

  // Adjusting state while rendering (React's pattern for reacting to new props).
  if (awaiting !== null && !isPending) {
    setAwaiting(null)
    setShownFavorite(isFavorite)
    setSuccess(
      isFavorite !== awaiting
        ? isFavorite ? PRODUCT_DETAILS.addedFavorite : PRODUCT_DETAILS.removedFavorite
        : null,
    )
  } else if (awaiting === null && isFavorite !== shownFavorite) {
    setShownFavorite(isFavorite)
    setSuccess(null)
  }

  const handleClick = () => {
    // A click while saving is ignored here too; the button stays enabled (focus kept).
    if (isPending) return
    setAwaiting(isFavorite)
    onToggle()
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={handleClick}
        aria-pressed={isFavorite}
        aria-busy={isPending || undefined}
        // aria-pressed: variants are emitted after the base utilities, so they override the
        // secondary variant's forest colours (a plain `text-favorite` would lose – see cn.ts).
        className="aria-pressed:border-favorite aria-pressed:text-favorite aria-pressed:hover:bg-favorite/5"
      >
        <HeartIcon filled={isFavorite} />
        {isFavorite ? PRODUCT_DETAILS.removeFavorite : PRODUCT_DETAILS.addFavorite}
      </Button>
      {/* Always in the accessibility tree (empty = zero height), so the first message is announced. */}
      <p role="status" className={error ? 'text-[13px] font-semibold text-danger' : 'text-[13px] text-moss'}>
        {error ?? success}
      </p>
      {error && onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {PRODUCT_DETAILS.retryFavorites}
        </Button>
      )}
    </>
  )
}

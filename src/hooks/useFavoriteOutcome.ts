import { useState } from 'react'
import { PRODUCT_DETAILS } from '../components/product-details/productDetailsContent'

export interface FavoriteOutcome {
  /** "Dodano do ulubionych." / "Usunięto z ulubionych." after the user's own save, else null. */
  success: string | null
  /** Call on the user's click, before starting the save. */
  markClick: () => void
}

/**
 * The polite success message of one favorite heart (Issue #58, shared with the
 * cards in #59). `awaiting` holds the state before the user's click until that
 * click has an outcome. The outcome is read once the save has ended (not
 * pending): a change shows a success; no change (guest, ignored click, rollback)
 * shows nothing. Any later change of `isFavorite` (Firestore sync, another
 * device) clears the message.
 */
export function useFavoriteOutcome(isFavorite: boolean, isPending: boolean): FavoriteOutcome {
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

  return { success, markClick: () => setAwaiting(isFavorite) }
}

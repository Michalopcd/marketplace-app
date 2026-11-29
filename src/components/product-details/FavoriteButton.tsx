import { useState } from 'react'
import { HeartIcon } from '../icons/HeartIcon'
import { Button } from '../ui/Button'
import { PRODUCT_DETAILS } from './productDetailsContent'

interface FavoriteButtonProps {
  isFavorite: boolean
  onToggle: () => void
}

/**
 * One toggle button with one heart (mockup v2): "Dodaj do ulubionych" ↔ "Usuń z
 * ulubionych", `aria-pressed` and a polite announcement after each toggle.
 */
export function FavoriteButton({ isFavorite, onToggle }: FavoriteButtonProps) {
  // Only announce changes the user made, never the initial state.
  const [hasToggled, setHasToggled] = useState(false)

  const handleClick = () => {
    setHasToggled(true)
    onToggle()
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={handleClick}
        aria-pressed={isFavorite}
        // aria-pressed: variants are emitted after the base utilities, so they override the
        // secondary variant's forest colours (a plain `text-favorite` would lose – see cn.ts).
        className="aria-pressed:border-favorite aria-pressed:text-favorite aria-pressed:hover:bg-favorite/5"
      >
        <HeartIcon filled={isFavorite} />
        {isFavorite ? PRODUCT_DETAILS.removeFavorite : PRODUCT_DETAILS.addFavorite}
      </Button>
      {/* Always in the accessibility tree (empty = zero height), so the first message is announced. */}
      <p role="status" className="text-[13px] text-moss">
        {hasToggled &&
          (isFavorite ? PRODUCT_DETAILS.addedFavorite : PRODUCT_DETAILS.removedFavorite)}
      </p>
    </>
  )
}

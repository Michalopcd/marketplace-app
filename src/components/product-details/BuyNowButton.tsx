import { useState } from 'react'
import { CartIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { PRODUCT_DETAILS } from './productDetailsContent'

interface Props {
  /**
   * For a sold listing: the id of the text explaining why buying is unavailable.
   * The button is then disabled and described by that text.
   */
  disabledReasonId?: string
}

/**
 * "Kup teraz" – the page's main action (mockup v3). Transactions are outside the MVP
 * (requirements §5), so for now it announces that purchases are coming soon.
 */
export function BuyNowButton({ disabledReasonId }: Props) {
  const [showNote, setShowNote] = useState(false)
  const isDisabled = disabledReasonId !== undefined

  return (
    <>
      <Button
        size="lg"
        onClick={() => setShowNote(true)}
        disabled={isDisabled}
        aria-describedby={disabledReasonId}
      >
        <CartIcon />
        {PRODUCT_DETAILS.buyNow}
      </Button>
      {/* Always in the accessibility tree while buying is possible, so the note is announced. */}
      {!isDisabled && (
        <p role="status">
          {showNote && (
            <span className="block bg-mint px-3.5 py-3 text-[13px] leading-relaxed text-ink">
              {PRODUCT_DETAILS.buySoon}
            </span>
          )}
        </p>
      )}
    </>
  )
}

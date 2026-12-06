import { useState } from 'react'
import { ChatIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { PRODUCT_DETAILS } from './productDetailsContent'

/**
 * "Napisz do sprzedającego" (Issue #14). Messaging is outside the MVP
 * (requirements §5), so for now it explains that – without leaving the page.
 */
export function ContactSellerButton() {
  const [showNote, setShowNote] = useState(false)

  return (
    <>
      {/* Outlined: "Kup teraz" is the page's only filled button (mockup v3). */}
      <Button variant="secondary" onClick={() => setShowNote(true)}>
        <ChatIcon />
        {PRODUCT_DETAILS.contactSeller}
      </Button>
      {/* Always in the accessibility tree (empty = zero height), so the note is announced. */}
      <p role="status">
        {showNote && (
          <span className="block bg-mint px-3.5 py-3 text-[13px] leading-relaxed text-ink">
            {PRODUCT_DETAILS.contactSoon}
          </span>
        )}
      </p>
    </>
  )
}

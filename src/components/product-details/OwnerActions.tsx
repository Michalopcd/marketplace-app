import { useId } from 'react'
import { useLeaveAfterDelete } from '../../hooks/useLeaveAfterDelete'
import type { Listing } from '../../types/listing'
import { editListingPath } from '../../utils/paths'
import { PencilIcon, UserIcon } from '../icons/icons'
import { DeleteListingDialog } from '../listing-form/DeleteListingDialog'
import { ButtonLink } from '../ui/ButtonLink'
import { OWNER_ACTIONS as C } from './productDetailsContent'
import { SoldToggle } from './SoldToggle'

interface OwnerActionsProps {
  listing: Listing
}

/**
 * The owner's card in PRODUCT DETAILS (Issue #40, Makiety C): edit, mark as
 * sold / back on sale, delete. It replaces the buyer's actions; the page shows
 * it only to the owner, and the Firestore Rules reject the same writes from
 * anyone else. The note is a live region, so a status change is announced.
 */
export function OwnerActions({ listing }: OwnerActionsProps) {
  const leaveAfterDelete = useLeaveAfterDelete()
  const headingId = useId()

  const toggle = (
    <SoldToggle key="toggle" listing={listing} variant={listing.isSold ? 'primary' : 'secondary'} />
  )

  const edit = (
    <ButtonLink
      key="edit"
      to={editListingPath(listing.id)}
      variant={listing.isSold ? 'secondary' : 'primary'}
      fullWidth
    >
      <PencilIcon />
      {C.edit}
    </ButtonLink>
  )

  return (
    <section aria-labelledby={headingId} className="mt-7 rounded-[14px] bg-mint p-5.5">
      <h2 id={headingId} className="flex items-center gap-2 text-sm font-extrabold text-forest">
        <UserIcon size={18} />
        {C.heading}
      </h2>
      <p role="status" className="mt-1.5 text-[13px] leading-normal">
        {listing.isSold ? C.soldNote : C.activeNote}
      </p>

      <div className="mt-4 grid gap-2.5">
        {/* Sold: bringing it back is the main action (Makiety C). */}
        {listing.isSold ? [toggle, edit] : [edit, toggle]}
        <DeleteListingDialog listing={listing} onDeleted={leaveAfterDelete} fullWidth />
      </div>
    </section>
  )
}

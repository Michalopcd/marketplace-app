import { cn } from '../../utils/cn'
import { AlertIcon } from '../icons/icons'

export const STALE_DATA_MESSAGE =
  'Brak połączenia z serwerem. Ogłoszenia mogą być nieaktualne – odświeżą się same po przywróceniu połączenia.'

interface StaleDataNoticeProps {
  /**
   * Hide from assistive technology when the page already announces the message
   * in its own live region (ProductGrid), so it is not read twice.
   */
  announcedElsewhere?: boolean
  className?: string
}

/** Says that listings shown from the local cache may be out of date (Issue #54). */
export function StaleDataNotice({ announcedElsewhere = false, className }: StaleDataNoticeProps) {
  return (
    <p
      aria-hidden={announcedElsewhere || undefined}
      className={cn(
        'mb-5 flex items-start gap-2.5 rounded-xl border border-line bg-white px-4 py-3.5 text-sm',
        className,
      )}
    >
      <AlertIcon size={18} className="mt-px shrink-0 text-danger" />
      {STALE_DATA_MESSAGE}
    </p>
  )
}

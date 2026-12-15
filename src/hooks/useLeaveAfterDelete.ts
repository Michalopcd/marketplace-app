import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { LISTING_DELETED_STATE } from '../utils/accountNotice'
import { PATHS } from '../utils/paths'

/**
 * After a listing is deleted: "Moje konto" with "Ogłoszenie zostało usunięte"
 * (Issue #40). `replace`, so "Wstecz" doesn't lead back to the deleted
 * listing. Passed to DeleteListingDialog as `onDeleted`, which runs before
 * the listing leaves the store: the page never flashes "Nie znaleziono".
 */
export function useLeaveAfterDelete(): () => Promise<void> {
  const navigate = useNavigate()

  return useCallback(async () => {
    await navigate(PATHS.profile, { replace: true, state: LISTING_DELETED_STATE })
  }, [navigate])
}

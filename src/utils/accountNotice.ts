/**
 * A one-time message for "Moje konto", passed in the router state after an
 * action that ends on that page (Issue #40: "Ogłoszenie zostało usunięte").
 * Router state rather than Redux: it belongs to that one visit only.
 */
export interface AccountNoticeState {
  accountNotice: 'listingDeleted'
}

export const LISTING_DELETED_STATE: AccountNoticeState = { accountNotice: 'listingDeleted' }

export function isListingDeletedState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Partial<AccountNoticeState>).accountNotice === 'listingDeleted'
  )
}

/**
 * A one-time message for "Mój profil", passed in the router state after an
 * action that ends on that page: "Ogłoszenie zostało usunięte" (Issue #40) and
 * "Zapisano zmiany w profilu" (Issue #57). Router state rather than Redux: it
 * belongs to that one visit only.
 */
export type AccountNotice = 'listingDeleted' | 'profileSaved' | 'profileSavedSessionFailed'

export interface AccountNoticeState {
  accountNotice: AccountNotice
}

const NOTICES: readonly AccountNotice[] = ['listingDeleted', 'profileSaved', 'profileSavedSessionFailed']

export const LISTING_DELETED_STATE: AccountNoticeState = { accountNotice: 'listingDeleted' }

/** After EDIT PROFILE saved; `sessionFailed` when Firebase Auth kept the old name (D3). */
export function profileSavedState(sessionFailed: boolean): AccountNoticeState {
  return { accountNotice: sessionFailed ? 'profileSavedSessionFailed' : 'profileSaved' }
}

export function accountNoticeOf(state: unknown): AccountNotice | null {
  if (typeof state !== 'object' || state === null) return null
  const notice = (state as Partial<AccountNoticeState>).accountNotice
  return NOTICES.find((known) => known === notice) ?? null
}

export function isListingDeletedState(state: unknown): boolean {
  return accountNoticeOf(state) === 'listingDeleted'
}

import type { AuthUser } from '../types/auth'

/**
 * The name to show for an account, or null when none was saved (e.g. a failed
 * `updateProfile` after registration) – callers then show their own placeholder.
 */
export function accountName(user: Pick<AuthUser, 'displayName'> | null): string | null {
  const name = user?.displayName?.trim()
  return name ? name : null
}

/**
 * The signed-in user as the app sees it (Sprint 3, Issue #22).
 *
 * A plain, serializable object (safe for Redux). The Firebase `User` object never
 * leaves `src/services/`: `authService` maps it to this shape.
 */
export interface AuthUser {
  uid: string
  email: string | null
  /** The name given at registration; `null` until Firebase stores it. */
  displayName: string | null
}

/**
 * Result of a registration. The account exists in both cases; `profileError` is set
 * when the name could not be saved, so the UI can say so instead of losing the error.
 */
export interface RegisterResult {
  user: AuthUser
  profileError: string | null
}

export type AuthAction = 'login' | 'register' | 'logout'

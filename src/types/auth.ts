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
  /**
   * Profile photo URL kept in Firebase Auth (Issue #57), shown in the header.
   * Left out when the account has none. The source of truth is `/users/{uid}`.
   */
  photoURL?: string
}

/** Session fields the profile page changes (Issue #57). `photoURL: null` removes the photo. */
export interface SessionProfileChanges {
  displayName?: string
  photoURL?: string | null
}

/** Session changes saved for one account: applied only while that account is signed in. */
export interface SessionProfileUpdate extends SessionProfileChanges {
  uid: string
}

/**
 * Result of a registration (Issue #35). The account exists in all cases.
 * `displayNameError` is set when `updateProfile` failed (name not saved to Auth).
 * `firestoreError` is set when `ensureUserProfile` failed (profile doc not created).
 */
export interface RegisterResult {
  user: AuthUser
  displayNameError: string | null
  firestoreError: string | null
}

export type AuthAction = 'login' | 'register' | 'logout'

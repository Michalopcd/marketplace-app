/**
 * Length limits of the profile name, bio and location, the same as in
 * `firestore.rules` → `/users/{uid}`. Kept apart from the zod schemas, so code
 * loaded on start (the auth listener, the profile repair notice) does not pull
 * zod into the first bundle (Issue #79). The schemas re-export them.
 */
export const NAME_MIN_LENGTH = 2
export const NAME_MAX_LENGTH = 50
export const BIO_MAX_LENGTH = 500
export const LOCATION_MAX_LENGTH = 60

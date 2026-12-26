import { z } from 'zod'
import { AUTH_VALIDATION_MESSAGES, NAME_MAX_LENGTH, NAME_MIN_LENGTH } from './authSchemas'
import { BIO_MAX_LENGTH, LOCATION_MAX_LENGTH } from './profileLimits'

/**
 * Validation of the editable profile fields (Issue #56). The limits match
 * `firestore.rules` → `/users/{uid}`; the avatar has its own service and the
 * e-mail never belongs to the public profile, so both are dropped here.
 */
export { BIO_MAX_LENGTH, LOCATION_MAX_LENGTH }

export const PROFILE_VALIDATION_MESSAGES = {
  nameRequired: AUTH_VALIDATION_MESSAGES.nameRequired,
  nameLength: AUTH_VALIDATION_MESSAGES.nameLength,
  bioTooLong: `Opis może mieć najwyżej ${BIO_MAX_LENGTH} znaków.`,
  locationTooLong: `Lokalizacja może mieć najwyżej ${LOCATION_MAX_LENGTH} znaków.`,
} as const

const M = PROFILE_VALIDATION_MESSAGES

export const profileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, M.nameRequired)
      .min(NAME_MIN_LENGTH, M.nameLength)
      .max(NAME_MAX_LENGTH, M.nameLength),
    bio: z.string().trim().max(BIO_MAX_LENGTH, M.bioTooLong).default(''),
    location: z.string().trim().max(LOCATION_MAX_LENGTH, M.locationTooLong).optional(),
  })
  // location: left out = keep the saved one; '' (also after trimming spaces) = remove it.
  .transform(({ location, ...rest }): { name: string; bio: string; location?: string } =>
    location === undefined ? rest : { ...rest, location },
  )

/** Form values before validation. */
export type ProfileFormValues = z.input<typeof profileSchema>
/** Validated, trimmed values written to `/users/{uid}`. */
export type ProfileInput = z.output<typeof profileSchema>

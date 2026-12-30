import { z } from 'zod'
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from './profileLimits'

/**
 * Validation of the LOGIN and REGISTER forms (Issue #24). Used by React Hook Form
 * through `zodResolver`; mistakes are shown next to the field before Firebase is
 * called. The REGISTER password rules are stricter than Firebase's own 6 characters.
 */
export { NAME_MAX_LENGTH, NAME_MIN_LENGTH }
/** NÓW password policy for new accounts (without its own policy Firebase accepts 6 characters). */
export const PASSWORD_MIN_LENGTH = 8
/** At least one uppercase letter A–Z (ASCII only, as the policy says). */
export const PASSWORD_UPPERCASE_PATTERN = /[A-Z]/
/**
 * At least one of the characters Firebase's password policy counts as special (Issue #84):
 * https://firebase.google.com/docs/auth/web/password-auth. The policy is set in Firebase Console
 * and must say the same. Any other character, also + = €, is allowed but does not count.
 */
export const PASSWORD_SPECIAL_PATTERN = /[$^*.[\]{}()?"!@#%&/\\,><':;|_~`-]/

export const AUTH_VALIDATION_MESSAGES = {
  nameRequired: 'Podaj imię.',
  nameLength: `Imię musi mieć od ${NAME_MIN_LENGTH} do ${NAME_MAX_LENGTH} znaków.`,
  emailRequired: 'Podaj adres e-mail.',
  emailInvalid: 'Podaj poprawny adres e-mail, np. imie@domena.pl.',
  passwordRequired: 'Podaj hasło.',
  passwordTooShort: `Hasło musi mieć co najmniej ${PASSWORD_MIN_LENGTH} znaków.`,
  passwordUppercase: 'Hasło musi zawierać co najmniej jedną wielką literę (A–Z).',
  passwordSpecial: 'Hasło musi zawierać co najmniej jeden znak specjalny, np. ! @ # lub ?. Znaki + = € nie wystarczą.',
  confirmRequired: 'Powtórz hasło.',
  passwordsDiffer: 'Hasła nie są takie same.',
} as const

const M = AUTH_VALIDATION_MESSAGES

// Trimmed first, so "  " counts as empty and " a@b.pl " is accepted.
const email = z
  .string()
  .trim()
  .min(1, M.emailRequired)
  .pipe(z.email(M.emailInvalid))

export const loginSchema = z.object({
  email,
  // Passwords are never trimmed: spaces are part of them.
  password: z.string().min(1, M.passwordRequired),
})

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, M.nameRequired)
      .min(NAME_MIN_LENGTH, M.nameLength)
      .max(NAME_MAX_LENGTH, M.nameLength),
    email,
    // Rules in the order they are reported; React Hook Form shows the first unmet one.
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, M.passwordTooShort)
      .regex(PASSWORD_UPPERCASE_PATTERN, M.passwordUppercase)
      .regex(PASSWORD_SPECIAL_PATTERN, M.passwordSpecial),
    confirmPassword: z.string().min(1, M.confirmRequired),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: M.passwordsDiffer,
    // Compare as soon as both passwords are there, even if other fields still have errors.
    when: ({ value }) => {
      const { password, confirmPassword } = (value ?? {}) as Record<string, unknown>
      return typeof password === 'string' && typeof confirmPassword === 'string' && confirmPassword !== ''
    },
  })

export type LoginValues = z.infer<typeof loginSchema>
export type RegisterValues = z.infer<typeof registerSchema>

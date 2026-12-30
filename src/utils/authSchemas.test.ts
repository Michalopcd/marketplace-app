import { describe, expect, it } from 'vitest'
import {
  AUTH_VALIDATION_MESSAGES as M,
  loginSchema,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  PASSWORD_MIN_LENGTH,
  registerSchema,
} from './authSchemas'

/** The first message for each field, as React Hook Form shows them. */
function fieldErrors(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  const errors: Record<string, string> = {}
  for (const issue of result.error?.issues ?? []) {
    const key = String(issue.path[0])
    errors[key] ??= issue.message
  }
  return errors
}

const validRegistration = {
  name: 'Anna',
  email: 'anna@example.com',
  password: 'Secret123!',
  confirmPassword: 'Secret123!',
}

describe('loginSchema', () => {
  it('accepts a valid e-mail and password, trimming only the e-mail', () => {
    expect(loginSchema.parse({ email: '  anna@example.com ', password: ' pass ' })).toEqual({
      email: 'anna@example.com',
      password: ' pass ',
    })
  })

  it('requires both fields', () => {
    expect(fieldErrors(loginSchema.safeParse({ email: '', password: '' }))).toEqual({
      email: M.emailRequired,
      password: M.passwordRequired,
    })
  })

  it('treats an e-mail of spaces as missing', () => {
    expect(fieldErrors(loginSchema.safeParse({ email: '   ', password: 'x' }))).toEqual({
      email: M.emailRequired,
    })
  })

  it.each(['anna', 'anna@', 'anna@example', '@example.com', 'anna example@x.pl'])(
    'rejects the malformed e-mail "%s"',
    (email) => {
      expect(fieldErrors(loginSchema.safeParse({ email, password: 'x' }))).toEqual({
        email: M.emailInvalid,
      })
    },
  )

  it('does not apply the registration length rule to the login password', () => {
    expect(loginSchema.safeParse({ email: 'anna@example.com', password: 'a' }).success).toBe(true)
  })
})

describe('registerSchema', () => {
  it('accepts valid data and trims the name and e-mail', () => {
    expect(
      registerSchema.parse({ ...validRegistration, name: '  Anna  ', email: ' anna@example.com ' }),
    ).toEqual(validRegistration)
  })

  it('requires every field', () => {
    expect(
      fieldErrors(registerSchema.safeParse({ name: '', email: '', password: '', confirmPassword: '' })),
    ).toEqual({
      name: M.nameRequired,
      email: M.emailRequired,
      password: M.passwordTooShort,
      confirmPassword: M.confirmRequired,
    })
  })

  it.each([
    ['one character', 'A', M.nameLength],
    ['spaces around one character', '  A  ', M.nameLength],
    ['only spaces', '    ', M.nameRequired],
    ['51 characters', 'a'.repeat(NAME_MAX_LENGTH + 1), M.nameLength],
  ])('rejects a name with %s', (_case, name, message) => {
    expect(fieldErrors(registerSchema.safeParse({ ...validRegistration, name }))).toEqual({ name: message })
  })

  it.each([
    ['2 characters', 'a'.repeat(NAME_MIN_LENGTH)],
    ['50 characters', 'a'.repeat(NAME_MAX_LENGTH)],
    ['50 characters after trimming', `  ${'a'.repeat(NAME_MAX_LENGTH)}  `],
  ])('accepts a name of %s', (_case, name) => {
    expect(registerSchema.safeParse({ ...validRegistration, name }).success).toBe(true)
  })

  it('needs a password of at least 8 characters', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8)
    const short = 'Ab!'.padEnd(PASSWORD_MIN_LENGTH - 1, 'a')
    const exact = 'Ab!'.padEnd(PASSWORD_MIN_LENGTH, 'a')

    expect(
      fieldErrors(registerSchema.safeParse({ ...validRegistration, password: short, confirmPassword: short })),
    ).toEqual({ password: M.passwordTooShort })
    expect(
      registerSchema.safeParse({ ...validRegistration, password: exact, confirmPassword: exact }).success,
    ).toBe(true)
  })

  // The list of Firebase's password policy (firebase.google.com/docs/auth/web/password-auth).
  it.each([...'^$*.[]{}()?"!@#%&/\\,><\':;|_~`-'])('accepts "%s" as the special character, like Firebase', (character) => {
    const password = `Secret123${character}`
    expect(registerSchema.safeParse({ ...validRegistration, password, confirmPassword: password }).success).toBe(true)
  })

  it.each(['+', '=', '€', '§', '–'])('does not count "%s" as the special character, because Firebase does not', (character) => {
    const password = `Secret123${character}`
    expect(fieldErrors(registerSchema.safeParse({ ...validRegistration, password, confirmPassword: password }))).toEqual(
      { password: M.passwordSpecial },
    )
  })

  it.each(['Secret1+=€!', 'Zażółć gęślą #1'])('allows any other character next to a special one ("%s")', (password) => {
    expect(registerSchema.parse({ ...validRegistration, password, confirmPassword: password }).password).toBe(password)
  })

  it('does not trim the password (spaces count as characters)', () => {
    const result = registerSchema.parse({ ...validRegistration, password: '  Abcde!', confirmPassword: '  Abcde!' })

    expect(result.password).toBe('  Abcde!')
  })

  it.each([
    ['only lowercase letters', 'secret123!'],
    ['an uppercase letter outside A-Z only', 'Ąsecret123!'],
  ])('needs an uppercase letter A-Z, not a password with %s', (_case, password) => {
    expect(fieldErrors(registerSchema.safeParse({ ...validRegistration, password, confirmPassword: password }))).toEqual(
      { password: M.passwordUppercase },
    )
  })

  it.each([
    ['letters and digits only', 'Secret123'],
    ['a space as the only extra character', 'Secret 123'],
    ['Polish letters only', 'Zażółćgęśl'],
  ])('needs a special character, not a password with %s', (_case, password) => {
    expect(fieldErrors(registerSchema.safeParse({ ...validRegistration, password, confirmPassword: password }))).toEqual(
      { password: M.passwordSpecial },
    )
  })

  it('reports the first unmet rule only, starting with the length', () => {
    expect(fieldErrors(registerSchema.safeParse({ ...validRegistration, password: 'abc', confirmPassword: 'abc' }))).toEqual({
      password: M.passwordTooShort,
    })
  })

  it('reports different passwords on the confirmation field', () => {
    expect(
      fieldErrors(registerSchema.safeParse({ ...validRegistration, confirmPassword: 'Secret124!' })),
    ).toEqual({ confirmPassword: M.passwordsDiffer })
  })

  it('reports different passwords together with errors in other fields', () => {
    expect(
      fieldErrors(registerSchema.safeParse({ ...validRegistration, name: 'A', confirmPassword: 'other1' })),
    ).toEqual({ name: M.nameLength, confirmPassword: M.passwordsDiffer })
  })

  it('waits with the comparison until the confirmation is filled in', () => {
    expect(fieldErrors(registerSchema.safeParse({ ...validRegistration, confirmPassword: '' }))).toEqual({
      confirmPassword: M.confirmRequired,
    })
  })

  it.each([null, undefined])('rejects %s instead of throwing', (value) => {
    expect(registerSchema.safeParse(value).success).toBe(false)
  })

  it('writes every message in Polish', () => {
    for (const message of Object.values(M)) {
      expect(message).toMatch(/[A-ZĄĆĘŁŃÓŚŹŻ].*\.$/)
    }
  })
})

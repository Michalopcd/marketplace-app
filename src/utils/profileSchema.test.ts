import { describe, expect, it } from 'vitest'
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from './authSchemas'
import {
  BIO_MAX_LENGTH,
  LOCATION_MAX_LENGTH,
  PROFILE_VALIDATION_MESSAGES as M,
  profileSchema,
} from './profileSchema'

const errorsOf = (input: unknown) => {
  const result = profileSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

describe('profileSchema (Issue #56)', () => {
  it('uses the same limits as firestore.rules', () => {
    expect([NAME_MIN_LENGTH, NAME_MAX_LENGTH, BIO_MAX_LENGTH, LOCATION_MAX_LENGTH]).toEqual([2, 50, 500, 60])
  })

  it('trims every field and keeps a filled location', () => {
    expect(profileSchema.parse({ name: '  Ola  ', bio: ' Lubię rowery. ', location: ' Kraków ' })).toEqual({
      name: 'Ola',
      bio: 'Lubię rowery.',
      location: 'Kraków',
    })
  })

  it('leaves out a missing location and treats a missing bio as empty', () => {
    expect(profileSchema.parse({ name: 'Ola' })).toEqual({ name: 'Ola', bio: '' })
  })

  it('turns a blank location into an empty string (= remove it)', () => {
    expect(profileSchema.parse({ name: 'Ola', bio: '', location: '' })).toEqual({ name: 'Ola', bio: '', location: '' })
    expect(profileSchema.parse({ name: 'Ola', bio: '', location: '   ' })).toEqual({ name: 'Ola', bio: '', location: '' })
  })

  it('accepts every field exactly at its limit', () => {
    const input = { name: 'N'.repeat(50), bio: 'B'.repeat(500), location: 'L'.repeat(60) }
    expect(profileSchema.parse(input)).toEqual(input)
  })

  it.each([
    ['an empty name', { name: '   ' }, M.nameRequired],
    ['a 1-character name', { name: 'A' }, M.nameLength],
    ['a 51-character name', { name: 'A'.repeat(51) }, M.nameLength],
    ['a 501-character bio', { name: 'Ola', bio: 'B'.repeat(501) }, M.bioTooLong],
    ['a 61-character location', { name: 'Ola', location: 'L'.repeat(61) }, M.locationTooLong],
  ])('rejects %s with a clear message', (_label, input, message) => {
    expect(errorsOf(input)).toContain(message)
  })

  it('checks the length after trimming', () => {
    expect(errorsOf({ name: ` ${'A'.repeat(50)} `, bio: ` ${'B'.repeat(500)} ` })).toEqual([])
  })

  it('drops fields outside the profile, such as an e-mail or the avatar', () => {
    const parsed = profileSchema.parse({ name: 'Ola', email: 'ola@example.com', avatarUrl: 'x', role: 'admin' })
    expect(parsed).toEqual({ name: 'Ola', bio: '' })
  })

  it('rejects values that are not text', () => {
    expect(profileSchema.safeParse({ name: 5 }).success).toBe(false)
    expect(profileSchema.safeParse({ name: 'Ola', bio: true }).success).toBe(false)
  })
})

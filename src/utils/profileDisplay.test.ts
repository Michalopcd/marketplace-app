import { describe, expect, it } from 'vitest'
import { initialOf, memberSince } from './profileDisplay'

describe('profileDisplay (Issue #57)', () => {
  it('formats the month in the genitive with the year', () => {
    expect(memberSince('2026-12-01T10:00:00.000Z')).toBe('grudnia 2026')
  })

  it('returns an empty text for an invalid date instead of throwing', () => {
    expect(() => memberSince('not-a-date')).not.toThrow()
    expect(memberSince('not-a-date')).toBe('')
    expect(memberSince('')).toBe('')
  })

  it('uses the first letter of the name, or "?"', () => {
    expect(initialOf(' łucja')).toBe('Ł')
    expect(initialOf('  ')).toBe('?')
  })
})

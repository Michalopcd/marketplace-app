import { describe, expect, it } from 'vitest'
import { accountName } from './accountName'

describe('accountName', () => {
  it('returns the saved name without surrounding spaces', () => {
    expect(accountName({ displayName: '  Anna ' })).toBe('Anna')
  })

  it.each([null, '', '   '])('returns null for the missing name %j', (displayName) => {
    expect(accountName({ displayName })).toBeNull()
  })

  it('returns null without a user', () => {
    expect(accountName(null)).toBeNull()
  })
})

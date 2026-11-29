import { describe, expect, it } from 'vitest'
import { mockUsers } from '../data/mockUsers'
import { getPublicUser } from './usersService'

describe('getPublicUser', () => {
  it('returns the public profile of a seller', async () => {
    const [user] = mockUsers

    expect(await getPublicUser(user.id, 0)).toEqual({
      id: user.id,
      name: user.name,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      location: user.location,
      createdAt: user.createdAt,
    })
  })

  it('never exposes the e-mail address (CLAUDE.md → PublicUser)', async () => {
    for (const user of mockUsers) {
      const profile = await getPublicUser(user.id, 0)

      expect(profile).not.toHaveProperty('email')
      expect(JSON.stringify(profile)).not.toContain(user.email)
    }
  })

  it('resolves with null for an unknown seller', async () => {
    expect(await getPublicUser('user-404', 0)).toBeNull()
  })

  it('returns a copy, so callers cannot change the mock source', async () => {
    const profile = await getPublicUser('user-1', 0)
    if (profile) profile.name = 'Changed'

    expect(mockUsers[0].name).not.toBe('Changed')
  })
})

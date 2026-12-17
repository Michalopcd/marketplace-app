import { beforeEach, describe, expect, it, vi } from 'vitest'

const updateProfile = vi.fn<(uid: string, values: unknown) => Promise<void>>()
vi.mock('../services/usersService', () => ({ updateProfile: (uid: string, v: unknown) => updateProfile(uid, v) }))

const uploadAvatar = vi.fn<(uid: string, file: File) => Promise<string>>()
const removeAvatar = vi.fn<(uid: string) => Promise<void>>()
vi.mock('../services/avatarService', () => ({
  uploadAvatar: (uid: string, file: File) => uploadAvatar(uid, file),
  removeAvatar: (uid: string) => removeAvatar(uid),
}))

const updateSessionProfile = vi.fn<(uid: string, changes: unknown) => Promise<void>>()
vi.mock('../services/authService', () => ({
  updateSessionProfile: (uid: string, c: unknown) => updateSessionProfile(uid, c),
}))

const { saveProfile } = await import('./saveProfile')

const values = { name: ' Ola ', bio: 'Rowery', location: 'Kraków' }
const file = new File(['x'], 'a.png', { type: 'image/png' })

beforeEach(() => {
  vi.clearAllMocks()
  updateProfile.mockResolvedValue()
  uploadAvatar.mockResolvedValue('https://img/new.webp')
  removeAvatar.mockResolvedValue()
  updateSessionProfile.mockResolvedValue()
})

describe('saveProfile (Issue #57)', () => {
  it('saves the text fields and copies the trimmed name to the session', async () => {
    const result = await saveProfile('u1', values, { kind: 'keep' })

    expect(updateProfile).toHaveBeenCalledWith('u1', values)
    expect(uploadAvatar).not.toHaveBeenCalled()
    expect(removeAvatar).not.toHaveBeenCalled()
    expect(updateSessionProfile).toHaveBeenCalledWith('u1', { displayName: 'Ola' })
    expect(result).toEqual({ session: { displayName: 'Ola' }, avatarFailed: false, sessionFailed: false })
  })

  it('uploads a new avatar after the text and puts its URL in the session', async () => {
    const result = await saveProfile('u1', values, { kind: 'new', file })

    expect(uploadAvatar).toHaveBeenCalledWith('u1', file)
    expect(updateProfile.mock.invocationCallOrder[0]).toBeLessThan(uploadAvatar.mock.invocationCallOrder[0])
    expect(updateSessionProfile).toHaveBeenCalledWith('u1', { displayName: 'Ola', photoURL: 'https://img/new.webp' })
    expect(result.session).toEqual({ displayName: 'Ola', photoURL: 'https://img/new.webp' })
  })

  it('removes the avatar and clears the session photo', async () => {
    const result = await saveProfile('u1', values, { kind: 'remove' })

    expect(removeAvatar).toHaveBeenCalledWith('u1')
    expect(result.session).toEqual({ displayName: 'Ola', photoURL: null })
  })

  it('throws and changes nothing else when the text cannot be saved', async () => {
    updateProfile.mockRejectedValue(new Error('unavailable'))

    await expect(saveProfile('u1', values, { kind: 'new', file })).rejects.toThrow('unavailable')
    expect(uploadAvatar).not.toHaveBeenCalled()
    expect(updateSessionProfile).not.toHaveBeenCalled()
  })

  it('keeps the saved text when the avatar fails and leaves the session photo alone', async () => {
    uploadAvatar.mockRejectedValue(new Error('storage/unauthorized'))

    const result = await saveProfile('u1', values, { kind: 'new', file })

    expect(result).toEqual({ session: { displayName: 'Ola' }, avatarFailed: true, sessionFailed: false })
    expect(updateSessionProfile).toHaveBeenCalledWith('u1', { displayName: 'Ola' })
  })

  it('reports a failed avatar removal the same way', async () => {
    removeAvatar.mockRejectedValue(new Error('permission-denied'))
    const result = await saveProfile('u1', values, { kind: 'remove' })
    expect(result.avatarFailed).toBe(true)
    expect(result.session).toEqual({ displayName: 'Ola' })
  })

  it('reports a session (Firebase Auth) failure after Firestore saved the profile', async () => {
    updateSessionProfile.mockRejectedValue(new Error('auth/network-request-failed'))

    const result = await saveProfile('u1', values, { kind: 'keep' })

    expect(result).toEqual({ session: { displayName: 'Ola' }, avatarFailed: false, sessionFailed: true })
  })
})

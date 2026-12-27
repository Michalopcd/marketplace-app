import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mockUsers } from '../data/mockUsers'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockRunTransaction = vi.fn<any>()
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockGetDoc = vi.fn<any>()
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockDoc = vi.fn<any>().mockReturnValue({ id: 'mock-ref', path: 'users/mock-ref' })
const mockServerTimestamp = vi.fn(() => ({ _sentinel: 'serverTimestamp' }))
const mockUpdateDoc = vi.fn<(ref: unknown, data: Record<string, unknown>) => Promise<void>>()
const mockDeleteField = vi.fn(() => ({ _sentinel: 'deleteField' }))
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockGetDocFromServer = vi.fn<any>()

vi.mock('firebase/firestore', () => ({
  doc: mockDoc,
  getDoc: mockGetDoc,
  runTransaction: mockRunTransaction,
  serverTimestamp: mockServerTimestamp,
  updateDoc: mockUpdateDoc,
  deleteField: mockDeleteField,
  getDocFromServer: mockGetDocFromServer,
}))

const mockIsFirestoreAvailable = vi.fn(() => true)

vi.mock('./firebase', () => ({
  getFirebaseDb: () => ({}),
  isFirestoreAvailable: () => mockIsFirestoreAvailable(),
}))

/** The next transaction reads this snapshot. */
function mockTransactionRead(snapshot: unknown) {
  mockRunTransaction.mockImplementationOnce(async (_db, run) =>
    (run as (tx: unknown) => Promise<unknown>)({ get: () => Promise.resolve(snapshot) }),
  )
}

describe('usersService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getPublicUser', () => {
    it('returns mock user without hitting Firestore', async () => {
      const { getPublicUser } = await import('./usersService')
      const [user] = mockUsers
      const result = await getPublicUser(user.id)

      expect(result).toEqual({
        id: user.id,
        name: user.name,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        location: user.location,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })
      expect(mockGetDoc).not.toHaveBeenCalled()
    })

    it('never exposes the e-mail address (CLAUDE.md → PublicUser)', async () => {
      const { getPublicUser } = await import('./usersService')
      for (const user of mockUsers) {
        const profile = await getPublicUser(user.id)
        expect(profile).not.toHaveProperty('email')
        expect(JSON.stringify(profile)).not.toContain(user.email)
      }
    })

    it('fetches from Firestore for unknown user', async () => {
      const { getPublicUser } = await import('./usersService')
      const ts = { toDate: () => new Date('2026-01-01T00:00:00.000Z') }
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => ({
          name: 'Firestore User',
          avatarUrl: null,
          bio: 'Bio text',
          createdAt: ts,
          updatedAt: ts,
        }),
      })

      const result = await getPublicUser('firestore-user-1')

      expect(mockGetDoc).toHaveBeenCalled()
      expect(result).toEqual({
        id: 'firestore-user-1',
        name: 'Firestore User',
        avatarUrl: null,
        bio: 'Bio text',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    })

    it('returns null for unknown Firestore user', async () => {
      const { getPublicUser } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      mockTransactionRead({ exists: () => false })

      expect(await getPublicUser('nonexistent-user')).toBeNull()
    })

    it('confirms a missing profile with a transaction, so an answer from before the save is not used (#71)', async () => {
      const { getPublicUser } = await import('./usersService')
      const ts = { toDate: () => new Date('2026-01-01T00:00:00.000Z') }
      mockGetDoc.mockResolvedValue({ exists: () => false })
      mockTransactionRead({
        exists: () => true,
        data: () => ({ name: 'Anna Testowa', avatarUrl: null, bio: '', createdAt: ts, updatedAt: ts }),
      })

      expect(await getPublicUser('just-registered')).toMatchObject({ id: 'just-registered', name: 'Anna Testowa' })
    })

    it('reports a failed confirmation as an error, not as a missing profile (#71)', async () => {
      const { getPublicUser } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })
      mockRunTransaction.mockRejectedValueOnce(new Error('unavailable'))

      await expect(getPublicUser('just-registered')).rejects.toThrow('unavailable')
    })

    it('re-throws network errors from Firestore', async () => {
      const { getPublicUser } = await import('./usersService')
      mockGetDoc.mockRejectedValue(new Error('Network error'))

      await expect(getPublicUser('error-user')).rejects.toThrow('Network error')
    })

    it('returns null when Firestore document has invalid fields', async () => {
      const { getPublicUser } = await import('./usersService')
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => ({
          name: 123,
          avatarUrl: null,
          bio: 'Bio text',
          createdAt: null,
          updatedAt: null,
        }),
      })

      expect(await getPublicUser('invalid-fields-user')).toBeNull()
    })
  })

  describe('ensureUserProfile', () => {
    it('creates a profile when it does not exist', async () => {
      const { ensureUserProfile } = await import('./usersService')
      let setArgs: Record<string, unknown> | null = null

      mockRunTransaction.mockImplementation(async (_db, fn) => {
        const tx = {
          get: vi.fn().mockResolvedValue({ exists: () => false }),
          set: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            setArgs = data
          }),
        }
        await (fn as (tx: unknown) => Promise<void>)(tx)
      })

      await ensureUserProfile('uid-1', 'Jan')

      expect(setArgs).not.toBeNull()
      expect(setArgs!.name).toBe('Jan')
      expect(setArgs!.avatarUrl).toBeNull()
      expect(setArgs!.bio).toBe('')
      expect(setArgs).not.toHaveProperty('email')
    })

    it('does not overwrite existing profile (idempotent)', async () => {
      const { ensureUserProfile } = await import('./usersService')
      const setFn = vi.fn()

      mockRunTransaction.mockImplementation(async (_db, fn) => {
        await (fn as (tx: unknown) => Promise<void>)({
          get: vi.fn().mockResolvedValue({ exists: () => true }),
          set: setFn,
        })
      })

      await ensureUserProfile('uid-1', 'Jan')

      expect(setFn).not.toHaveBeenCalled()
    })

    it('rejects name shorter than 2 characters', async () => {
      const { ensureUserProfile } = await import('./usersService')
      await expect(ensureUserProfile('uid-1', 'A')).rejects.toThrow('2–50')
    })

    it('rejects name longer than 50 characters', async () => {
      const { ensureUserProfile } = await import('./usersService')
      await expect(ensureUserProfile('uid-1', 'A'.repeat(51))).rejects.toThrow('2–50')
    })

    it('trims whitespace from name', async () => {
      const { ensureUserProfile } = await import('./usersService')
      let setArgs: Record<string, unknown> | null = null

      mockRunTransaction.mockImplementation(async (_db, fn) => {
        await (fn as (tx: unknown) => Promise<void>)({
          get: vi.fn().mockResolvedValue({ exists: () => false }),
          set: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            setArgs = data
          }),
        })
      })

      await ensureUserProfile('uid-1', '  Jan  ')
      expect(setArgs!.name).toBe('Jan')
    })
  })

  describe('checkAndRepairProfile', () => {
    it('returns ready when profile exists', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => true })

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toBe('ready')
    })

    it('creates profile and returns ready when missing with valid name', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })
      mockRunTransaction.mockImplementation(async (_db, fn) => {
        await (fn as (tx: unknown) => Promise<void>)({
          get: vi.fn().mockResolvedValue({ exists: () => false }),
          set: vi.fn(),
        })
      })

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toBe('ready')
    })

    it('returns missing when no profile and no displayName', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      expect(await checkAndRepairProfile('uid-1', null)).toBe('missing')
    })

    it('returns missing when displayName is too short', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      expect(await checkAndRepairProfile('uid-1', 'A')).toBe('missing')
    })

    it('returns missing when displayName is too long', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      expect(await checkAndRepairProfile('uid-1', 'A'.repeat(51))).toBe('missing')
    })

    it('returns error when Firestore throws', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockRejectedValue(new Error('Firestore down'))

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toBe('error')
    })

    it('returns ready when Firestore is not available (D11)', async () => {
      mockIsFirestoreAvailable.mockReturnValue(false)
      const { checkAndRepairProfile } = await import('./usersService')

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toBe('ready')
      expect(mockGetDoc).not.toHaveBeenCalled()
    })
  })

  describe('when Firestore is not available (D11)', () => {
    it('ensureUserProfile is a no-op', async () => {
      mockIsFirestoreAvailable.mockReturnValue(false)
      const { ensureUserProfile } = await import('./usersService')

      await ensureUserProfile('uid-1', 'Jan')
      expect(mockRunTransaction).not.toHaveBeenCalled()
    })

    it('getPublicUser returns null for non-mock user', async () => {
      mockIsFirestoreAvailable.mockReturnValue(false)
      const { getPublicUser } = await import('./usersService')

      expect(await getPublicUser('unknown-user')).toBeNull()
      expect(mockGetDoc).not.toHaveBeenCalled()
    })

    it('getPublicUser still returns mock users', async () => {
      mockIsFirestoreAvailable.mockReturnValue(false)
      const { getPublicUser } = await import('./usersService')
      const [user] = mockUsers

      const result = await getPublicUser(user.id)
      expect(result).not.toBeNull()
      expect(result!.name).toBe(user.name)
    })
  })

  describe('getPublicUser – avatarUrl type (Issue #56)', () => {
    it('ignores an avatarUrl that is not a string', async () => {
      mockIsFirestoreAvailable.mockReturnValue(true)
      const { getPublicUser } = await import('./usersService')
      const ts = { toDate: () => new Date('2026-01-01T00:00:00.000Z') }
      mockGetDoc.mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ name: 'Ola', avatarUrl: 42, bio: '', createdAt: ts, updatedAt: ts }),
      })
      expect((await getPublicUser('firestore-user'))?.avatarUrl).toBeNull()
    })
  })

  describe('updateProfile (Issue #56)', () => {
    it('writes the trimmed name, bio and location with a fresh updatedAt', async () => {
      const { updateProfile } = await import('./usersService')
      mockUpdateDoc.mockResolvedValueOnce()

      await updateProfile('u1', { name: '  Ola ', bio: ' Rowery ', location: ' Kraków ' })

      expect(mockDoc).toHaveBeenCalledWith(expect.anything(), 'users', 'u1')
      expect(mockUpdateDoc).toHaveBeenCalledWith(expect.anything(), {
        name: 'Ola',
        bio: 'Rowery',
        location: 'Kraków',
        updatedAt: { _sentinel: 'serverTimestamp' },
      })
    })

    it.each([['an empty', ''], ['a blank', '   ']])('removes the location field when it is %s string', async (_label, location) => {
      const { updateProfile } = await import('./usersService')
      mockUpdateDoc.mockResolvedValueOnce()

      await updateProfile('u1', { name: 'Ola', bio: '', location })

      expect(mockUpdateDoc.mock.calls[0][1].location).toEqual({ _sentinel: 'deleteField' })
    })

    it('leaves the saved location untouched when location is omitted', async () => {
      const { updateProfile } = await import('./usersService')
      mockUpdateDoc.mockResolvedValueOnce()

      await updateProfile('u1', { name: 'Ola', bio: '' })

      expect(mockUpdateDoc.mock.calls[0][1]).not.toHaveProperty('location')
      expect(mockDeleteField).not.toHaveBeenCalled()
    })

    it('never writes fields outside the profile (e-mail, avatar, createdAt)', async () => {
      const { updateProfile } = await import('./usersService')
      mockUpdateDoc.mockResolvedValueOnce()

      await updateProfile('u1', { name: 'Ola', email: 'ola@example.com', avatarUrl: 'x', createdAt: 1 } as never)

      expect(Object.keys(mockUpdateDoc.mock.calls[0][1]).sort()).toEqual(['bio', 'name', 'updatedAt'])
    })

    it('rejects invalid data before calling Firestore', async () => {
      const { updateProfile } = await import('./usersService')
      await expect(updateProfile('u1', { name: 'A', bio: '' })).rejects.toThrow()
      expect(mockUpdateDoc).not.toHaveBeenCalled()
    })

    it('passes Firestore errors to the caller', async () => {
      const { updateProfile } = await import('./usersService')
      mockUpdateDoc.mockRejectedValueOnce(new Error('permission-denied'))
      await expect(updateProfile('u1', { name: 'Ola', bio: '' })).rejects.toThrow('permission-denied')
    })
  })

  describe('setAvatarUrl (Issue #56)', () => {
    function transactionWith(data: Record<string, unknown> | null) {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: () => data !== null, data: () => data }),
        update: vi.fn(),
      }
      mockRunTransaction.mockImplementationOnce(async (...args: unknown[]) => (args[1] as (t: typeof tx) => unknown)(tx))
      return tx
    }

    it('sets the new URL and returns the previous one', async () => {
      const { setAvatarUrl } = await import('./usersService')
      const tx = transactionWith({ name: 'Ola', avatarUrl: 'old-url' })

      await expect(setAvatarUrl('u1', 'new-url')).resolves.toBe('old-url')
      expect(tx.update).toHaveBeenCalledWith(expect.anything(), {
        avatarUrl: 'new-url',
        updatedAt: { _sentinel: 'serverTimestamp' },
      })
    })

    it('clears the avatar and returns null when there was none', async () => {
      const { setAvatarUrl } = await import('./usersService')
      const tx = transactionWith({ name: 'Ola', avatarUrl: null })

      await expect(setAvatarUrl('u1', null)).resolves.toBeNull()
      expect(tx.update.mock.calls[0][1].avatarUrl).toBeNull()
    })

    it('treats a previous value that is not a string as no avatar', async () => {
      const { setAvatarUrl } = await import('./usersService')
      transactionWith({ name: 'Ola', avatarUrl: 7 })
      await expect(setAvatarUrl('u1', null)).resolves.toBeNull()
    })

    it('fails when the profile does not exist', async () => {
      const { setAvatarUrl } = await import('./usersService')
      const tx = transactionWith(null)
      await expect(setAvatarUrl('u1', 'new-url')).rejects.toThrow()
      expect(tx.update).not.toHaveBeenCalled()
    })
  })

  describe('getAvatarUrlFromServer (Issue #56)', () => {
    it('reads the profile from the server, never from the local cache', async () => {
      const { getAvatarUrlFromServer } = await import('./usersService')
      mockGetDocFromServer.mockResolvedValueOnce({ exists: () => true, data: () => ({ avatarUrl: 'url-1' }) })

      await expect(getAvatarUrlFromServer('u1')).resolves.toBe('url-1')
      expect(mockGetDocFromServer).toHaveBeenCalledTimes(1)
      expect(mockGetDoc).not.toHaveBeenCalled()
    })

    it('returns null for a missing profile or a value that is not a string', async () => {
      const { getAvatarUrlFromServer } = await import('./usersService')
      mockGetDocFromServer.mockResolvedValueOnce({ exists: () => false, data: () => undefined })
      await expect(getAvatarUrlFromServer('u1')).resolves.toBeNull()
      mockGetDocFromServer.mockResolvedValueOnce({ exists: () => true, data: () => ({ avatarUrl: 3 }) })
      await expect(getAvatarUrlFromServer('u1')).resolves.toBeNull()
    })

    it('throws when the server cannot be reached', async () => {
      const { getAvatarUrlFromServer } = await import('./usersService')
      mockGetDocFromServer.mockRejectedValueOnce(new Error('unavailable'))
      await expect(getAvatarUrlFromServer('u1')).rejects.toThrow('unavailable')
    })
  })
})

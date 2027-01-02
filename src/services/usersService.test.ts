import { describe, expect, it, vi, beforeEach } from 'vitest'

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
  Bytes: { fromUint8Array: (bytes: Uint8Array) => ({ bytes }) },
}))

const mockIsFirestoreAvailable = vi.fn(() => true)
const mockCurrentUserId = vi.fn<() => string | null>(() => null)

vi.mock('./firestore/db', () => ({ getFirebaseDb: () => ({}) }))
vi.mock('./firebase', () => ({
  currentUserId: () => mockCurrentUserId(),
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
    // Issue #84: the sample users are for tests and the seed only, never for the app.
    it('reads an id of the sample catalogue from Firestore like any other', async () => {
      const { getPublicUser } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })
      mockTransactionRead({ exists: () => false })

      expect(await getPublicUser('user-1')).toBeNull()
      expect(mockGetDoc).toHaveBeenCalled()
    })

    it('never exposes the e-mail address (CLAUDE.md → PublicUser)', async () => {
      const { getPublicUser } = await import('./usersService')
      const ts = { toDate: () => new Date('2026-01-01T00:00:00.000Z') }
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => ({ name: 'Ola', email: 'ola@example.com', avatarUrl: null, bio: '', createdAt: ts, updatedAt: ts }),
      })
      const profile = await getPublicUser('u1')
      expect(profile).toMatchObject({ id: 'u1', name: 'Ola' })
      expect(profile).not.toHaveProperty('email')
      expect(JSON.stringify(profile)).not.toContain('ola@example.com')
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
        return (fn as (tx: unknown) => Promise<unknown>)({
          get: vi.fn().mockResolvedValue({ exists: () => true, data: () => ({ avatarUrl: 'https://img/a.webp' }) }),
          set: setFn,
        })
      })

      expect(await ensureUserProfile('uid-1', 'Jan')).toBe('https://img/a.webp')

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
      mockGetDoc.mockResolvedValue({ exists: () => true, data: () => ({ avatarUrl: 'https://img/a.webp' }) })

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toEqual({ status: 'ready', avatarUrl: 'https://img/a.webp' })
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

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toMatchObject({ status: 'ready' })
    })

    it('reports no photo when the profile has none or a wrong one', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => true, data: () => ({ avatarUrl: 42 }) })

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toEqual({ status: 'ready', avatarUrl: null })
    })

    it('returns missing when no profile and no displayName', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      expect(await checkAndRepairProfile('uid-1', null)).toEqual({ status: 'missing' })
    })

    it('returns missing when displayName is too short', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      expect(await checkAndRepairProfile('uid-1', 'A')).toEqual({ status: 'missing' })
    })

    it('returns missing when displayName is too long', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockResolvedValue({ exists: () => false })

      expect(await checkAndRepairProfile('uid-1', 'A'.repeat(51))).toEqual({ status: 'missing' })
    })

    it('returns error when Firestore throws', async () => {
      const { checkAndRepairProfile } = await import('./usersService')
      mockGetDoc.mockRejectedValue(new Error('Firestore down'))

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toEqual({ status: 'error' })
    })

    it('returns ready when Firestore is not available (D11)', async () => {
      mockIsFirestoreAvailable.mockReturnValue(false)
      const { checkAndRepairProfile } = await import('./usersService')

      expect(await checkAndRepairProfile('uid-1', 'Jan')).toMatchObject({ status: 'ready' })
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

    it('getPublicUser returns null without reading', async () => {
      mockIsFirestoreAvailable.mockReturnValue(false)
      const { getPublicUser } = await import('./usersService')

      expect(await getPublicUser('unknown-user')).toBeNull()
      expect(mockGetDoc).not.toHaveBeenCalled()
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

  describe('saveAvatar (Issue #84)', () => {
    const photo = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })
    const ADDRESS = /^firestore:users\/u1\/avatar\/photo\?v=[0-9a-f-]{36}$/
    const REFS = { profile: { path: 'users/u1' }, photo: { path: 'users/u1/avatar/photo' } }

    beforeEach(() => {
      mockCurrentUserId.mockReturnValue('u1')
      mockDoc.mockImplementation((...args: unknown[]) => ({ path: args.slice(1).join('/') }))
    })

    function transactionWith(exists: boolean) {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: () => exists }),
        set: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      }
      mockRunTransaction.mockImplementationOnce(async (...args: unknown[]) => (args[1] as (t: typeof tx) => unknown)(tx))
      return tx
    }
    /** The server's answer about the profile after a failed save. */
    const serverHas = (avatarUrl: unknown) =>
      mockGetDocFromServer.mockResolvedValueOnce({ data: () => ({ avatarUrl }) })

    it('saves the picture and its new address in one transaction', async () => {
      const { saveAvatar } = await import('./usersService')
      const tx = transactionWith(true)

      const url = await saveAvatar('u1', photo)
      expect(url).toMatch(ADDRESS)
      expect(tx.set).toHaveBeenCalledExactlyOnceWith(REFS.photo, { data: { bytes: new Uint8Array([1, 2, 3]) } })
      expect(tx.update).toHaveBeenCalledExactlyOnceWith(REFS.profile, {
        avatarUrl: url,
        updatedAt: { _sentinel: 'serverTimestamp' },
      })
      expect(mockRunTransaction).toHaveBeenCalledOnce()

      transactionWith(true)
      expect(await saveAvatar('u1', photo)).not.toBe(url)
    })

    it('removes both in one transaction', async () => {
      const { saveAvatar } = await import('./usersService')
      const tx = transactionWith(true)

      await expect(saveAvatar('u1', null)).resolves.toBeNull()
      expect(tx.delete).toHaveBeenCalledExactlyOnceWith(REFS.photo)
      expect(tx.update.mock.calls[0]).toMatchObject([REFS.profile, { avatarUrl: null }])
    })

    it('writes nothing when the profile does not exist', async () => {
      const { saveAvatar } = await import('./usersService')
      const tx = transactionWith(false)
      serverHas(undefined)
      await expect(saveAvatar('u1', photo)).rejects.toThrow('Profil użytkownika nie istnieje.')
      expect(tx.set).not.toHaveBeenCalled()
      expect(tx.update).not.toHaveBeenCalled()
    })

    it('succeeds when only the answer was lost: the server has the new address', async () => {
      const { saveAvatar } = await import('./usersService')
      let sent: unknown
      mockRunTransaction.mockImplementationOnce(async (...args: unknown[]) => {
        await (args[1] as (tx: unknown) => Promise<unknown>)({
          get: async () => ({ exists: () => true }),
          set: vi.fn(),
          update: (_ref: unknown, data: { avatarUrl: unknown }) => {
            sent = data.avatarUrl
          },
        })
        throw Object.assign(new Error('unavailable'), { code: 'unavailable' })
      })
      mockGetDocFromServer.mockImplementationOnce(async () => ({ data: () => ({ avatarUrl: sent }) }))

      expect(await saveAvatar('u1', photo)).toBe(sent)
    })

    it.each([
      ['the server has another address', () => serverHas('firestore:users/u1/avatar/photo?v=old')],
      ['the server cannot be asked', () => mockGetDocFromServer.mockRejectedValueOnce(new Error('offline'))],
    ])('reports the original error when %s', async (_, answer) => {
      const { saveAvatar } = await import('./usersService')
      mockRunTransaction.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { code: 'unavailable' }))
      answer()
      await expect(saveAvatar('u1', photo)).rejects.toThrow('unavailable')
    })

    it('does not ask the server after a refusal', async () => {
      const { saveAvatar } = await import('./usersService')
      mockRunTransaction.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'permission-denied' }))
      await expect(saveAvatar('u1', null)).rejects.toThrow('no')
      expect(mockGetDocFromServer).not.toHaveBeenCalled()
    })
  })
})

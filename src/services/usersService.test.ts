import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mockUsers } from '../data/mockUsers'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockRunTransaction = vi.fn<any>()
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockGetDoc = vi.fn<any>()
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockDoc = vi.fn<any>().mockReturnValue({ id: 'mock-ref', path: 'users/mock-ref' })
const mockServerTimestamp = vi.fn(() => ({ _sentinel: 'serverTimestamp' }))

vi.mock('firebase/firestore', () => ({
  doc: mockDoc,
  getDoc: mockGetDoc,
  runTransaction: mockRunTransaction,
  serverTimestamp: mockServerTimestamp,
}))

const mockIsFirestoreAvailable = vi.fn(() => true)

vi.mock('./firebase', () => ({
  getFirebaseDb: () => ({}),
  isFirestoreAvailable: () => mockIsFirestoreAvailable(),
}))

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

      expect(await getPublicUser('nonexistent-user')).toBeNull()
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
})

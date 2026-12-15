import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import {
  assertSafeEmulator,
  assertSafeId,
  createAccount,
  deleteUserData,
  filesOf,
  FIRESTORE_EMULATOR_URL,
  getDocument,
  listingIdsOf,
  PROJECT_ID,
  readFile,
  STORAGE_BUCKET,
  STORAGE_EMULATOR_URL,
} from './emulator'

/**
 * Guards of the E2E clean-up helpers (Issue #41). No browser: these check
 * that a helper refuses anything but a local emulator and a plain id, and
 * that cleaning one account leaves every other account's data alone –
 * including an id that starts with the same characters.
 */
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

test.describe('E2E emulator helpers', () => {
  test('refuse a real Firebase project, a remote host or a wrong port', () => {
    expect(() => assertSafeEmulator('https://identitytoolkit.googleapis.com')).toThrow(/Refusing/)
    expect(() => assertSafeEmulator('http://10.0.0.5:9099')).toThrow(/Refusing/)
    expect(() => assertSafeEmulator('http://127.0.0.1:9100')).toThrow(/Refusing/)
    expect(() => assertSafeEmulator(undefined, 'my-real-project')).toThrow(/Refusing/)
    expect(() => assertSafeEmulator()).not.toThrow()
  })

  test('refuse ids that could widen a path or a prefix', () => {
    for (const id of ['', '../users', 'a/b', 'a b', '*', 'a%2Fb', 'x'.repeat(129)]) {
      expect(() => assertSafeId(id)).toThrow(/Refusing/)
    }
    expect(() => assertSafeId('aZ09_-')).not.toThrow()
  })

  test('send no request at all for an unsafe id or file name', async () => {
    const realFetch = globalThis.fetch
    const requests: string[] = []
    globalThis.fetch = (input) => {
      requests.push(String(input))
      return Promise.reject(new Error('no request expected'))
    }
    try {
      await expect(deleteUserData('')).rejects.toThrow(/Refusing/)
      await expect(deleteUserData('../')).rejects.toThrow(/Refusing/)
      await expect(filesOf('a/b')).rejects.toThrow(/Refusing/)
      await expect(listingIdsOf('*')).rejects.toThrow(/Refusing/)
      await expect(getDocument('users', '../listings')).rejects.toThrow(/Refusing/)
      await expect(readFile('users/x/avatar.png')).rejects.toThrow(/Refusing/)
    } finally {
      globalThis.fetch = realFetch
    }
    expect(requests).toEqual([])
  })

  test('remove one account\'s data and nothing of anyone else\'s', async () => {
    assertSafeEmulator()
    const documents = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents`
    const files = `${STORAGE_EMULATOR_URL}/v0/b/${STORAGE_BUCKET}/o`
    const suffix = randomUUID().slice(0, 8)

    const target = await createAccount({
      email: `guard-target-${suffix}@example.test`,
      password: 'Sekret!2026',
      displayName: 'Cel',
    })
    const other = await createAccount({
      email: `guard-other-${suffix}@example.test`,
      password: 'Sekret!2026',
      displayName: 'Inny',
    })
    // Same first characters as the target: a prefix without "/" would match it.
    const neighbour = `${target.localId}x`
    const owners = [target.localId, other.localId, neighbour]

    try {
      for (const uid of owners) {
        const profile = await fetch(`${documents}/users/${uid}`, {
          method: 'PATCH',
          headers: ADMIN,
          body: JSON.stringify({ fields: { name: { stringValue: 'Tester' } } }),
        })
        expect(profile.ok).toBe(true)
        const listing = await fetch(`${documents}/listings/guard-${uid}`, {
          method: 'PATCH',
          headers: ADMIN,
          body: JSON.stringify({ fields: { userId: { stringValue: uid } } }),
        })
        expect(listing.ok).toBe(true)
        const name = `users/${uid}/listings/guard-${uid}/photo.webp`
        const file = await fetch(`${files}?name=${encodeURIComponent(name)}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer owner', 'Content-Type': 'image/webp' },
          body: new Uint8Array([1, 2, 3]),
        })
        expect(file.ok).toBe(true)
      }

      await deleteUserData(target.localId)

      expect(await getDocument('users', target.localId)).toBeNull()
      expect(await listingIdsOf(target.localId)).toEqual([])
      expect(await filesOf(target.localId)).toEqual([])

      for (const uid of [other.localId, neighbour]) {
        expect(await getDocument('users', uid)).not.toBeNull()
        expect(await listingIdsOf(uid)).toEqual([`guard-${uid}`])
        expect(await filesOf(uid)).toEqual([`users/${uid}/listings/guard-${uid}/photo.webp`])
      }
    } finally {
      // This test's own data only; repeated clean-up is harmless.
      for (const uid of owners) await deleteUserData(uid)
    }
  })
})

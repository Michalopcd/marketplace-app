import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  setupStorageEnv,
  type RulesTestEnvironment,
} from './helpers'

const PROJECT_ID = 'demo-rules-storage'
let env: RulesTestEnvironment

beforeAll(async () => { env = await setupStorageEnv(PROJECT_ID) })
afterAll(async () => { await env?.cleanup() })

const OWNER = 'user-1'
const OTHER = 'user-2'
const LISTING_ID = 'listing-abc'
const PREFIX = `users/${OWNER}/listings/${LISTING_ID}`

const RUN_ID = Math.random().toString(36).slice(2, 8)
let pathCounter = 0
function uniquePath(ext: 'webp' | 'jpg' = 'webp') {
  return `${PREFIX}/${RUN_ID}-${++pathCounter}.${ext}`
}

type CompatStorage = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['storage']>

function upload(storage: CompatStorage, path: string, data: Uint8Array, contentType: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const task = storage.ref(path).put(data, { contentType })
    task.then(resolve, reject)
  })
}

/** An unsigned token, accepted only by the emulator. */
function emulatorToken(uid: string): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const claims = { iss: `https://securetoken.google.com/${PROJECT_ID}`, aud: PROJECT_ID, sub: uid, user_id: uid, iat: now, exp: now + 3600 }
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.`
}

/** HTTP status of listing a folder as this user (`null`: guest): 200 allowed, 403 denied by the rules. */
async function listStatus(folder: string, uid: string | null): Promise<number> {
  const response = await fetch(
    `http://127.0.0.1:9199/v0/b/${PROJECT_ID}.appspot.com/o?delimiter=%2F&prefix=${encodeURIComponent(folder)}`,
    { headers: uid === null ? {} : { Authorization: `Firebase ${emulatorToken(uid)}` } },
  )
  return response.status
}

function webpBlob() {
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
}

function jpegBlob() {
  return new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0])
}

describe('Storage rules', () => {
  describe('get (public read)', () => {
    it('allows anonymous get of an existing file', async () => {
      const path = uniquePath()
      const ownerStorage = env.authenticatedContext(OWNER).storage()
      await upload(ownerStorage, path, webpBlob(), 'image/webp')
      const anonStorage = env.unauthenticatedContext().storage()
      await assertSucceeds(anonStorage.ref(path).getDownloadURL())
    })

    it('allows authenticated get of an existing file', async () => {
      const path = uniquePath()
      const ownerStorage = env.authenticatedContext(OWNER).storage()
      await upload(ownerStorage, path, webpBlob(), 'image/webp')
      const otherStorage = env.authenticatedContext(OTHER).storage()
      await assertSucceeds(otherStorage.ref(path).getDownloadURL())
    })
  })

  describe('list', () => {
    // Over HTTP (Issue #80): `listAll()` of the compat SDK used by the test environment
    // fails for everyone on the emulator, so it cannot show whether a rule works.
    const LISTING_FOLDER = `${PREFIX}/`
    const AVATAR_FOLDER = `users/${OWNER}/avatar/`

    // The emulator also answers 403 to a broken token. Each user listing their own folder
    // proves that both tokens work, so the 403s below come from the rules.
    it.each([OWNER, OTHER])('lets %s list only their own avatar folder', async (uid) => {
      expect(await listStatus(`users/${uid}/avatar/`, uid)).toBe(200)
      expect(await listStatus(`users/${uid === OWNER ? OTHER : OWNER}/avatar/`, uid)).toBe(403)
    })

    it.each([
      ['another user', OTHER],
      ['guest', null],
    ])('rejects listing by %s', async (_, uid) => {
      expect(await listStatus(AVATAR_FOLDER, uid)).toBe(403)
      expect(await listStatus(LISTING_FOLDER, uid)).toBe(403)
      expect(await listStatus('users/', uid)).toBe(403)
      expect(await listStatus(`users/${OWNER}/listings/`, uid)).toBe(403)
      expect(await listStatus('', uid)).toBe(403)
    })
  })

  describe('create (upload)', () => {
    it('allows owner to upload webp to their listing folder', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertSucceeds(upload(storage, uniquePath(), webpBlob(), 'image/webp'))
    })

    it('allows owner to upload jpeg', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertSucceeds(upload(storage, uniquePath('jpg'), jpegBlob(), 'image/jpeg'))
    })

    it('allows owner to upload thumbnail with _thumb suffix', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      const path = `${PREFIX}/${RUN_ID}-thumb-${++pathCounter}_thumb.webp`
      await assertSucceeds(upload(storage, path, webpBlob(), 'image/webp'))
    })

    it('rejects upload to another user\'s folder', async () => {
      const storage = env.authenticatedContext(OTHER).storage()
      await assertFails(upload(storage, uniquePath(), webpBlob(), 'image/webp'))
    })

    it('rejects unauthenticated upload', async () => {
      const storage = env.unauthenticatedContext().storage()
      await assertFails(upload(storage, uniquePath(), webpBlob(), 'image/webp'))
    })

    it('rejects image/png content type', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, uniquePath(), new Uint8Array([0x89, 0x50, 0x4E, 0x47]), 'image/png'))
    })

    it('rejects image/gif content type', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, uniquePath(), new Uint8Array([0x47, 0x49, 0x46, 0x38]), 'image/gif'))
    })

    it('rejects text/html content type', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, uniquePath(), new Uint8Array([0x3C]), 'text/html'))
    })

    it('rejects file >= 2 MB', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      const bigFile = new Uint8Array(2 * 1024 * 1024)
      await assertFails(upload(storage, uniquePath(), bigFile, 'image/webp'))
    })

    it('rejects filename with invalid characters', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, `${PREFIX}/bad file name!.webp`, webpBlob(), 'image/webp'))
    })

    it('rejects overwriting an existing file (resource == null)', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      const path = uniquePath()
      await upload(storage, path, webpBlob(), 'image/webp')
      await assertFails(upload(storage, path, webpBlob(), 'image/webp'))
      // Verify original file still accessible after rejected overwrite
      await assertSucceeds(storage.ref(path).getDownloadURL())
    })

    it('rejects .webp file with image/jpeg content type (MIME mismatch)', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, uniquePath(), jpegBlob(), 'image/jpeg'))
    })

    it('rejects .jpg file with image/webp content type (MIME mismatch)', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, uniquePath('jpg'), webpBlob(), 'image/webp'))
    })
  })

  describe('update (metadata)', () => {
    it('rejects metadata update on existing file', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      const path = uniquePath()
      await upload(storage, path, webpBlob(), 'image/webp')
      await assertFails(storage.ref(path).updateMetadata({ customMetadata: { foo: 'bar' } }))
    })
  })

  describe('delete', () => {
    it('allows owner to delete their own file', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      const path = uniquePath()
      await upload(storage, path, webpBlob(), 'image/webp')
      await assertSucceeds(storage.ref(path).delete())
    })

    it('rejects deleting another user\'s file', async () => {
      const path = uniquePath()
      const ownerStorage = env.authenticatedContext(OWNER).storage()
      await upload(ownerStorage, path, webpBlob(), 'image/webp')

      const otherStorage = env.authenticatedContext(OTHER).storage()
      await assertFails(otherStorage.ref(path).delete())
    })
  })

  describe('another user and a guest (Issue #80)', () => {
    it.each([
      ['another user', () => env.authenticatedContext(OTHER).storage()],
      ['guest', () => env.unauthenticatedContext().storage()],
    ] as const)('%s can only read a listing photo', async (_, storage) => {
      const path = uniquePath()
      await upload(env.authenticatedContext(OWNER).storage(), path, webpBlob(), 'image/webp')

      await assertSucceeds(storage().ref(path).getMetadata())
      await assertFails(upload(storage(), path, webpBlob(), 'image/webp'))
      await assertFails(upload(storage(), uniquePath(), webpBlob(), 'image/webp'))
      await assertFails(storage().ref(path).updateMetadata({ cacheControl: 'no-store' }))
      await assertFails(storage().ref(path).delete())
      // Still there after all the rejected attempts.
      await assertSucceeds(storage().ref(path).getMetadata())
    })
  })

  describe('avatar: users/{uid}/avatar/{file} (Issue #56)', () => {
    let avatarCounter = 0
    const avatarPath = (uid = OWNER, ext = 'webp') => `users/${uid}/avatar/${RUN_ID}-a${++avatarCounter}.${ext}`
    const bytes = (size: number) => new Uint8Array(size)

    it('lets the owner upload a WebP or JPEG avatar', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertSucceeds(upload(storage, avatarPath(), webpBlob(), 'image/webp'))
      await assertSucceeds(upload(storage, avatarPath(OWNER, 'jpg'), jpegBlob(), 'image/jpeg'))
    })

    it('accepts a file just under 1 MB and rejects 1 MB', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertSucceeds(upload(storage, avatarPath(), bytes(1024 * 1024 - 1), 'image/webp'))
      await assertFails(upload(storage, avatarPath(), bytes(1024 * 1024), 'image/webp'))
    })

    it.each([
      ['a PNG', 'png', 'image/png'],
      ['a WebP name with a JPEG type', 'webp', 'image/jpeg'],
      ['a JPEG name with a WebP type', 'jpg', 'image/webp'],
      ['an SVG', 'svg', 'image/svg+xml'],
    ])('rejects %s', async (_label, ext, type) => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, avatarPath(OWNER, ext), webpBlob(), type))
    })

    it("rejects an upload to another user's avatar folder and a guest upload", async () => {
      await assertFails(upload(env.authenticatedContext(OTHER).storage(), avatarPath(OWNER), webpBlob(), 'image/webp'))
      await assertFails(upload(env.unauthenticatedContext().storage(), avatarPath(OWNER), webpBlob(), 'image/webp'))
    })

    it('rejects nested folders and unsafe file names', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, `users/${OWNER}/avatar/sub/${RUN_ID}.webp`, webpBlob(), 'image/webp'))
      await assertFails(upload(storage, `users/${OWNER}/avatar/a b.webp`, webpBlob(), 'image/webp'))
    })

    it('never overwrites an avatar and denies metadata updates', async () => {
      const path = avatarPath()
      const storage = env.authenticatedContext(OWNER).storage()
      await assertSucceeds(upload(storage, path, webpBlob(), 'image/webp'))
      await assertFails(upload(storage, path, webpBlob(), 'image/webp'))
      await assertFails(storage.ref(path).updateMetadata({ cacheControl: 'no-cache' }))
    })

    it('lets anyone read an avatar, and only the owner list and delete them', async () => {
      const path = avatarPath()
      await assertSucceeds(upload(env.authenticatedContext(OWNER).storage(), path, webpBlob(), 'image/webp'))

      await assertSucceeds(env.unauthenticatedContext().storage().ref(path).getMetadata())
      await assertFails(env.authenticatedContext(OTHER).storage().ref(`users/${OWNER}/avatar`).listAll())
      await assertSucceeds(env.authenticatedContext(OWNER).storage().ref(`users/${OWNER}/avatar`).listAll())
      await assertFails(env.authenticatedContext(OTHER).storage().ref(path).delete())
      await assertFails(env.unauthenticatedContext().storage().ref(path).delete())
      await assertSucceeds(env.authenticatedContext(OWNER).storage().ref(path).delete())
    })
  })

  describe('files outside users/{uid}/listings/**', () => {
    it('rejects upload to root', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, 'malicious.webp', webpBlob(), 'image/webp'))
    })

    it('rejects upload to users/ without listings path', async () => {
      const storage = env.authenticatedContext(OWNER).storage()
      await assertFails(upload(storage, `users/${OWNER}/avatar.webp`, webpBlob(), 'image/webp'))
    })
  })
})

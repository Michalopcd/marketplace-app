import firebase from 'firebase/compat/app'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, setupFirestoreEnv, type RulesTestEnvironment } from './helpers'

/**
 * Issue #84 – the profile photo is a document of its owner, `users/{uid}/avatar/photo`.
 * Own emulator project, see firestore.test.ts.
 */
const ALICE = 'alice'
const PHOTO = `users/${ALICE}/avatar/photo`
const VERSION = '0b5e2f7c-1a2b-4c3d-8e9f-0123456789ab'
const MAX_BYTES = 60_000
const WEBP = [0x52, 0x49, 0x46, 0x46, 0xff, 0xfe, 0x01, 0x02, 0x57, 0x45, 0x42, 0x50]
const JPEG = [0xff, 0xd8, 0xff, 0xe0]

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupFirestoreEnv(`demo-rules-avatar-${crypto.randomUUID().slice(0, 6)}`)
})
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(`users/${ALICE}`).set({
      name: 'Alicja', avatarUrl: null, bio: '', createdAt: new Date(), updatedAt: new Date(),
    })
  })
})
afterAll(async () => {
  await env?.clearFirestore()
  await env?.cleanup()
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()
const guest = () => env.unauthenticatedContext().firestore()

function picture(header: number[] = WEBP, size = 1000) {
  const bytes = new Uint8Array(size).fill(0xab)
  bytes.set(header.slice(0, size))
  return { data: firebase.firestore.Blob.fromUint8Array(bytes) }
}
const url = (uid = ALICE, version = VERSION) => `firestore:users/${uid}/avatar/photo?v=${version}`
const setUrl = (avatarUrl: unknown, uid = ALICE) =>
  as(uid).doc(`users/${ALICE}`).update({ avatarUrl, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })

describe('/users/{uid}/avatar/photo', () => {
  it('the owner adds, replaces and deletes the photo', async () => {
    const photo = as(ALICE).doc(PHOTO)
    await assertSucceeds(photo.set(picture()))
    await assertSucceeds(photo.set(picture(JPEG)))
    await assertSucceeds(photo.delete())
    await assertSucceeds(photo.delete())
  })

  it.each([
    ['another user', () => as('bob')],
    ['a guest', guest],
  ])('%s can only read it', async (_, db) => {
    await assertFails(db().doc(PHOTO).set(picture()))
    await as(ALICE).doc(PHOTO).set(picture())
    await assertFails(db().doc(PHOTO).set(picture(JPEG)))
    await assertFails(db().doc(PHOTO).delete())
    const saved = await assertSucceeds(db().doc(PHOTO).get())
    expect(saved.exists).toBe(true)
  })

  it('allows 60 kB and not one byte more', async () => {
    const photo = as(ALICE).doc(PHOTO)
    await assertSucceeds(photo.set(picture(WEBP, MAX_BYTES)))
    await assertFails(photo.set(picture(WEBP, MAX_BYTES + 1)))
    await assertFails(photo.set(picture(JPEG, MAX_BYTES + 1)))
  })

  it.each([
    ['a PNG', picture([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['a GIF', picture([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])],
    ['an SVG', { data: firebase.firestore.Blob.fromUint8Array(new TextEncoder().encode(`<svg onload="alert(1)">${' '.repeat(200)}</svg>`)) }],
    ['a WAV, which starts like WebP', picture([...WEBP.slice(0, 8), 0x57, 0x41, 0x56, 0x45])],
    ['a file that differs from WebP only in the fourth byte', picture([0x52, 0x49, 0x46, 0x45, ...WEBP.slice(4)])],
    ['a file that differs from WebP only in the ninth byte', picture([...WEBP.slice(0, 8), 0x17, 0x45, 0x42, 0x50])],
    ['an incomplete JPEG signature', picture([0xff, 0xd8, 0xfe, 0xe0])],
    ['a JPEG signature further in the file', picture([0x00, ...JPEG])],
    ['an HTML page after one byte of WebP', { data: firebase.firestore.Blob.fromUint8Array(new TextEncoder().encode('R<script>alert(1)</script>')) }],
    ['an empty file', { data: firebase.firestore.Blob.fromUint8Array(new Uint8Array()) }],
    ['text', { data: 'UklGRgAAAABXRUJQ' }],
    ['no picture', {}],
    ['another field', { ...picture(), name: 'x' }],
  ])('rejects %s', async (_, data) => {
    await assertFails(as(ALICE).doc(PHOTO).set(data))
  })

  it('allows no other document next to it and no list', async () => {
    await assertFails(as(ALICE).doc(`users/${ALICE}/avatar/second`).set(picture()))
    await assertFails(as(ALICE).collection(`users/${ALICE}/avatar`).limit(1).get())
  })
})

describe('avatarUrl of the profile', () => {
  it('points at the own photo or nowhere', async () => {
    await assertSucceeds(setUrl(url()))
    await assertSucceeds(setUrl(null))
  })

  it.each([
    ["another user's photo", url('bob')],
    ['a uid that only starts with the own one', url('alice2')],
    ['a favorite', `firestore:users/${ALICE}/favorites/x?v=${VERSION}`],
    ['no version', `firestore:users/${ALICE}/avatar/photo`],
    ['a version that is not a UUID', url(ALICE, 'x')],
    ['extra text', `${url()}&x=https://evil.example`],
    ['text before it', `https://evil.example/${url()}`],
    ['a website', 'https://evil.example/a.webp'],
    ['a file in Storage', `http://127.0.0.1:9199/v0/b/demo-now-marketplace.firebasestorage.app/o/users%2Falice%2Favatar%2Fa.webp?alt=media&token=${VERSION}`],
    ['a number', 42],
  ])('rejects %s', async (_, avatarUrl) => {
    await assertFails(setUrl(avatarUrl))
  })

  it("rejects a change of someone else's", async () => {
    await assertFails(setUrl(url(), 'bob'))
    await assertFails(setUrl(url('bob'), 'bob'))
  })

  it('a profile with an address from before Firestore photos can still be edited, but not get one', async () => {
    const old = 'http://127.0.0.1:9198/v0/b/demo-now-marketplace-local.firebasestorage.app/o/old.webp'
    await env.withSecurityRulesDisabled((context) => context.firestore().doc(`users/${ALICE}`).update({ avatarUrl: old }))
    const now = firebase.firestore.FieldValue.serverTimestamp()
    await assertSucceeds(as(ALICE).doc(`users/${ALICE}`).update({ name: 'Ala', updatedAt: now }))
    await assertFails(setUrl(old.replace('old', 'new')))
  })

  it('photo and address are saved together or not at all', async () => {
    const db = as(ALICE)
    const save = (avatarUrl: string) => {
      const batch = db.batch()
      batch.set(db.doc(PHOTO), picture())
      batch.update(db.doc(`users/${ALICE}`), { avatarUrl, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
      return batch.commit()
    }
    await assertFails(save(url('bob')))
    expect((await db.doc(PHOTO).get()).exists).toBe(false)
    await assertSucceeds(save(url()))
    expect((await db.doc(PHOTO).get()).exists).toBe(true)
  })
})

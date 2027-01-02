import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'

/**
 * Firebase Emulator admin helpers for E2E tests (Issues #26, #33).
 *
 * The emulator addresses and project come from `.env.e2e`, the same file the app
 * reads in `vite --mode e2e`, so tests and app always talk to the same emulators.
 * Every call goes through `assertSafeEmulator`: it accepts only plain HTTP on
 * 127.0.0.1/localhost, the expected ports (as in firebase.json), and exactly the
 * project `demo-now-marketplace`, so these helpers can never touch a real Firebase project.
 */
const env = parseEnv(readFileSync(resolve(import.meta.dirname, '..', '.env.e2e'), 'utf8'))

export const EMULATOR_URL = env.VITE_AUTH_EMULATOR_URL ?? ''
export const FIRESTORE_EMULATOR_URL = env.VITE_FIRESTORE_EMULATOR_URL ?? ''
export const STORAGE_EMULATOR_URL = env.VITE_STORAGE_EMULATOR_URL ?? ''
export const PROJECT_ID = env.VITE_FIREBASE_PROJECT_ID ?? ''
const API_KEY = env.VITE_FIREBASE_API_KEY ?? ''

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost'])
const EXPECTED_PROJECT_ID = 'demo-now-marketplace'

const EMULATOR_PORTS: Record<string, string> = {
  auth: '9099',
  firestore: '8080',
  storage: '9199',
}

function refuse(reason: string): never {
  throw new Error(`Refusing to use emulator: ${reason}`)
}

function assertSafeUrl(url: string, name: string, expectedPort: string): void {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    refuse(`${name} "${url}" is not a valid URL.`)
  }
  if (parsed.protocol !== 'http:') refuse(`${name} "${url}" is not plain HTTP.`)
  if (!LOCAL_HOSTS.has(parsed.hostname)) refuse(`${name} host "${parsed.hostname}" is not 127.0.0.1 or localhost.`)
  if (parsed.port !== expectedPort) refuse(`${name} port "${parsed.port}" is not ${expectedPort}.`)
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    refuse(`${name} "${url}" must be an origin like http://127.0.0.1:${expectedPort}.`)
  }
}

export function assertSafeEmulator(
  url: string = EMULATOR_URL,
  projectId: string = PROJECT_ID,
): void {
  assertSafeUrl(url, 'Auth', EMULATOR_PORTS.auth)
  assertSafeUrl(FIRESTORE_EMULATOR_URL, 'Firestore', EMULATOR_PORTS.firestore)
  assertSafeUrl(STORAGE_EMULATOR_URL, 'Storage', EMULATOR_PORTS.storage)
  if (projectId !== EXPECTED_PROJECT_ID) refuse(`project "${projectId}" is not "${EXPECTED_PROJECT_ID}".`)
}

const identityToolkit = (path: string) => `${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/${path}`

// The emulator treats "Bearer owner" as an admin token; it means nothing to real Firebase.
const ADMIN_HEADERS = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

async function call(url: string, init: RequestInit): Promise<unknown> {
  assertSafeEmulator()
  const response = await fetch(url, init)
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`Auth Emulator request failed (${response.status}): ${JSON.stringify(body)}`)
  }
  return body
}

export interface EmulatorAccount {
  localId: string
  email: string
  password: string
  displayName: string
}

/** Creates an account through the emulator's REST API, without touching the UI. */
export async function createAccount(user: Omit<EmulatorAccount, 'localId'>): Promise<EmulatorAccount> {
  const body = await call(identityToolkit(`accounts:signUp?key=${API_KEY}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...user, returnSecureToken: true }),
  })
  if (typeof body !== 'object' || body === null || !('localId' in body) || typeof body.localId !== 'string') {
    throw new Error('Auth Emulator sign-up returned no localId.')
  }
  return { ...user, localId: body.localId }
}

/** Finds the account id for an e-mail, or `null`; used to clean up accounts made through the UI. */
export async function findAccountId(email: string): Promise<string | null> {
  const body = await call(identityToolkit(`projects/${PROJECT_ID}/accounts:lookup`), {
    method: 'POST',
    headers: ADMIN_HEADERS,
    body: JSON.stringify({ email: [email] }),
  })
  if (typeof body !== 'object' || body === null || !('users' in body) || !Array.isArray(body.users)) return null
  const [user]: unknown[] = body.users
  return typeof user === 'object' && user !== null && 'localId' in user && typeof user.localId === 'string'
    ? user.localId
    : null
}

/** Deletes one account by id; tests running in parallel keep theirs. */
export async function deleteAccount(localId: string): Promise<void> {
  await call(identityToolkit(`projects/${PROJECT_ID}/accounts:delete`), {
    method: 'POST',
    headers: ADMIN_HEADERS,
    body: JSON.stringify({ localId }),
  })
}

// ── Firestore and Storage (Issue #41) ──────────────────────────────────────
//
// Read-only checks plus the clean-up of ONE test account's data. There is no
// function that clears a collection, a bucket or a project: every write below
// takes a uid, checks it, and touches only documents whose path or `userId`
// is that uid and files under `users/{uid}/`.

export const STORAGE_BUCKET = env.VITE_FIREBASE_STORAGE_BUCKET ?? ''
const EXPECTED_BUCKET = `${EXPECTED_PROJECT_ID}.firebasestorage.app`

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/

/** Throws for anything but a plain id: an empty or odd id could widen a path or a prefix. */
export function assertSafeId(id: string, what = 'id'): void {
  if (!SAFE_ID.test(id)) refuse(`${what} "${id}" is not a plain id.`)
}

function firestoreBase(): string {
  assertSafeEmulator()
  return `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents`
}

function storageBase(): string {
  assertSafeEmulator()
  if (STORAGE_BUCKET !== EXPECTED_BUCKET) refuse(`bucket "${STORAGE_BUCKET}" is not "${EXPECTED_BUCKET}".`)
  return `${STORAGE_EMULATOR_URL}/v0/b/${STORAGE_BUCKET}/o`
}

async function adminFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, headers: ADMIN_HEADERS })
}

async function expectOk(response: Response, what: string, allowNotFound = false): Promise<void> {
  if (response.ok || (allowNotFound && response.status === 404)) return
  throw new Error(`${what} failed (${response.status}): ${await response.text()}`)
}

/** A Firestore REST value turned into plain JSON (timestamps as ISO strings). */
export type FirestoreValue =
  | string
  | number
  | boolean
  | null
  | FirestoreValue[]
  | { [key: string]: FirestoreValue }

type RestValue = Record<string, unknown>

function decodeValue(value: RestValue): FirestoreValue {
  if ('stringValue' in value) return value.stringValue as string
  if ('timestampValue' in value) return value.timestampValue as string
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue as number
  if ('booleanValue' in value) return value.booleanValue as boolean
  if ('nullValue' in value) return null
  if ('arrayValue' in value) {
    const { values = [] } = value.arrayValue as { values?: RestValue[] }
    return values.map(decodeValue)
  }
  if ('mapValue' in value) {
    const { fields = {} } = value.mapValue as { fields?: Record<string, RestValue> }
    return decodeFields(fields)
  }
  throw new Error(`Unsupported Firestore value: ${JSON.stringify(value)}`)
}

function decodeFields(fields: Record<string, RestValue>): { [key: string]: FirestoreValue } {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]))
}

/** A document's fields, or `null` when it does not exist. Read-only. */
export async function getDocument(
  collection: 'users' | 'listings',
  id: string,
): Promise<{ [key: string]: FirestoreValue } | null> {
  assertSafeId(id, `${collection} id`)
  const response = await adminFetch(`${firestoreBase()}/${collection}/${id}`)
  if (response.status === 404) return null
  await expectOk(response, `Read ${collection}/${id}`)
  const body = (await response.json()) as { fields?: Record<string, RestValue> }
  return decodeFields(body.fields ?? {})
}

/** Ids of the listings whose `userId` is this account. Read-only. */
export async function listingIdsOf(uid: string): Promise<string[]> {
  assertSafeId(uid, 'uid')
  const response = await adminFetch(`${firestoreBase()}:runQuery`, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'listings' }],
        where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: uid } } },
      },
    }),
  })
  await expectOk(response, 'Listing query')
  const rows = (await response.json()) as { document?: { name: string } }[]
  return rows.flatMap((row) => (row.document ? [row.document.name.split('/').pop() ?? ''] : []))
}

/** Listing ids in `users/{uid}/favorites` (Issue #58). Read-only. */
export async function favoriteIdsOf(uid: string): Promise<string[]> {
  assertSafeId(uid, 'uid')
  const ids: string[] = []
  let pageToken = ''
  do {
    const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
    const response = await adminFetch(`${firestoreBase()}/users/${uid}/favorites?pageSize=300${page}`)
    await expectOk(response, 'Favorites list')
    const body = (await response.json()) as { documents?: { name: string }[]; nextPageToken?: string }
    ids.push(...(body.documents ?? []).map((item) => item.name.split('/').pop() ?? ''))
    pageToken = body.nextPageToken ?? ''
  } while (pageToken)
  return ids
}

/** The photo address the account has in Firebase Auth, or `null`. Read-only. */
export async function authPhotoUrlOf(uid: string): Promise<string | null> {
  assertSafeId(uid, 'uid')
  const response = await adminFetch(identityToolkit(`projects/${PROJECT_ID}/accounts:lookup`), {
    method: 'POST',
    body: JSON.stringify({ localId: [uid] }),
  })
  await expectOk(response, `Look up account ${uid}`)
  const { users } = (await response.json()) as { users: [{ photoUrl?: string }] }
  return users[0].photoUrl ?? null
}

/** The profile photo in Firestore (Issue #84), or `null`. Read-only. */
export async function avatarOf(uid: string): Promise<Buffer | null> {
  assertSafeId(uid, 'uid')
  const response = await adminFetch(`${firestoreBase()}/users/${uid}/avatar/photo`)
  if (response.status === 404) return null
  await expectOk(response, `Read users/${uid}/avatar/photo`)
  const { fields } = (await response.json()) as { fields: { data: { bytesValue: string } } }
  return Buffer.from(fields.data.bytesValue, 'base64')
}

/** Object names under `users/{uid}/` (the trailing slash keeps "uid1" from matching "uid10"). Read-only. */
export async function filesOf(uid: string): Promise<string[]> {
  assertSafeId(uid, 'uid')
  const names: string[] = []
  let pageToken = ''
  do {
    const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
    const response = await adminFetch(`${storageBase()}?prefix=${encodeURIComponent(`users/${uid}/`)}${page}`)
    await expectOk(response, 'Storage list')
    const body = (await response.json()) as { items?: { name: string }[]; nextPageToken?: string }
    names.push(...(body.items ?? []).map((item) => item.name))
    pageToken = body.nextPageToken ?? ''
  } while (pageToken)
  return names.sort()
}

/** A stored file's bytes and content type. Read-only. */
export async function readFile(name: string): Promise<{ bytes: Buffer; contentType: string }> {
  if (!/^users\/[A-Za-z0-9_-]+\/listings\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(webp|jpg)$/.test(name)) {
    refuse(`file "${name}" is not a listing photo path.`)
  }
  const object = `${storageBase()}/${encodeURIComponent(name)}`
  const meta = await adminFetch(object)
  await expectOk(meta, `Read metadata of ${name}`)
  const { contentType } = (await meta.json()) as { contentType: string }
  const media = await adminFetch(`${object}?alt=media`)
  await expectOk(media, `Download ${name}`)
  return { bytes: Buffer.from(await media.arrayBuffer()), contentType }
}

/**
 * Removes ONE test account and everything it owns: its listings (by `userId`),
 * its favorites, its photo and profile `/users/{uid}`, its files under `users/{uid}/` and the account.
 * Missing items are fine; other accounts' data is never read for deletion.
 */
export async function deleteUserData(uid: string): Promise<void> {
  assertSafeId(uid, 'uid')

  // In one write: the emulator queues every write for the closed tabs of earlier tests too,
  // so a hundred separate deletes late in a run took all its memory (Issue #84).
  const listingIds = await listingIdsOf(uid)
  listingIds.forEach((listingId) => assertSafeId(listingId, 'listing id'))
  if (listingIds.length > 0) {
    const documents = `projects/${PROJECT_ID}/databases/(default)/documents`
    await expectOk(
      await adminFetch(`${firestoreBase()}:commit`, {
        method: 'POST',
        body: JSON.stringify({ writes: listingIds.map((id) => ({ delete: `${documents}/listings/${id}` })) }),
      }),
      `Delete ${listingIds.length} listings of ${uid}`,
    )
  }

  for (const listingId of await favoriteIdsOf(uid)) {
    assertSafeId(listingId, 'favorite id')
    await expectOk(
      await adminFetch(`${firestoreBase()}/users/${uid}/favorites/${listingId}`, { method: 'DELETE' }),
      `Delete users/${uid}/favorites/${listingId}`,
      true,
    )
  }

  for (const path of [`users/${uid}/avatar/photo`, `users/${uid}`]) {
    await expectOk(await adminFetch(`${firestoreBase()}/${path}`, { method: 'DELETE' }), `Delete ${path}`, true)
  }

  const prefix = `users/${uid}/`
  for (const name of await filesOf(uid)) {
    if (!name.startsWith(prefix)) refuse(`file "${name}" is outside ${prefix}.`)
    await expectOk(
      await adminFetch(`${storageBase()}/${encodeURIComponent(name)}`, { method: 'DELETE' }),
      `Delete file ${name}`,
      true,
    )
  }

  // The account may be gone already (or never existed, e.g. a neighbour id in a guard test).
  const response = await adminFetch(identityToolkit(`projects/${PROJECT_ID}/accounts:delete`), {
    method: 'POST',
    body: JSON.stringify({ localId: uid }),
  })
  if (!response.ok && !(await response.text()).includes('USER_NOT_FOUND')) {
    throw new Error(`Delete account ${uid} failed (${response.status}).`)
  }
}

// ── WebP inspection (Issue #41) ────────────────────────────────────────────

export interface WebpInfo {
  width: number
  height: number
  /** RIFF chunk ids, e.g. ["VP8 "] or ["VP8X", "VP8 ", "EXIF"]. */
  chunks: string[]
}

/** Reads a WebP file's size and chunk list without decoding it; throws if it is not WebP. */
export function webpInfo(bytes: Buffer): WebpInfo {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('Not a WebP file.')
  }
  const chunks: string[] = []
  let width = 0
  let height = 0
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    const data = offset + 8
    chunks.push(id)
    if (id === 'VP8X') {
      width = bytes.readUIntLE(data + 4, 3) + 1
      height = bytes.readUIntLE(data + 7, 3) + 1
    } else if (id === 'VP8 ' && width === 0) {
      width = bytes.readUInt16LE(data + 6) & 0x3fff
      height = bytes.readUInt16LE(data + 8) & 0x3fff
    } else if (id === 'VP8L' && width === 0) {
      const bits = bytes.readUInt32LE(data + 1)
      width = (bits & 0x3fff) + 1
      height = ((bits >> 14) & 0x3fff) + 1
    }
    offset = data + size + (size % 2)
  }
  return { width, height, chunks }
}
